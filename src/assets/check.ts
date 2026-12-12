/**
 * Read a hand- or Claude-written SVG, turn it into kit parts and check it against a style. Pure: no file system.
 * Every issue has a code, the element it is about and a fix a writer (person or model) can act on.
 */
import {apply, bbox, IDENTITY, mul, parsePath, parseSvg, parseTransform, pathPoints, scaleOf, type Mat, type Pt, type SvgNode} from './svg';
import {DOT_R, formatPart, round, type Part} from './parts';
import type {KindStyle} from './style';

export type Issue = {level: 'error' | 'warn'; code: string; where?: string; msg: string; fix?: string};
export type CheckResult = {ok: boolean; issues: Issue[]; parts: string[]; title?: string; stats: {parts: number; accent: number; bounds?: {x0: number; y0: number; x1: number; y1: number}}};

const SHAPES = new Set(['path', 'line', 'polyline', 'polygon', 'circle', 'ellipse', 'rect']);
const IGNORED = new Set(['title', 'desc', 'metadata']);
/** Attributes a shape may carry; anything else is reported (it would change the look, or the renderer drops it). */
const GEOMETRY: Record<string, string[]> = {
  path: ['d'], line: ['x1', 'y1', 'x2', 'y2'], polyline: ['points'], polygon: ['points'],
  circle: ['cx', 'cy', 'r'], ellipse: ['cx', 'cy', 'rx', 'ry'], rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
};
const PAINT_OK = new Set(['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'class', 'id', 'transform', 'data-accent', 'style', 'xmlns', 'xmlns:xlink', 'viewBox', 'width', 'height', 'version', 'aria-hidden', 'role', 'focusable']);
const NEUTRAL = /^(currentColor|#000|#000000|black|none|inherit)$/i;

type Ctx = {m: Mat; tf: string; accent: boolean; fill: string; where: string};

export function checkSvg(src: string, style: KindStyle): CheckResult {
  const issues: Issue[] = [];
  const err = (code: string, msg: string, fix?: string, where?: string) => issues.push({level: 'error', code, msg, fix, where});
  const warn = (code: string, msg: string, fix?: string, where?: string) => issues.push({level: 'warn', code, msg, fix, where});
  let svg: SvgNode;
  try { svg = parseSvg(src); } catch (e) {
    return {ok: false, issues: [{level: 'error', code: 'PARSE', msg: (e as Error).message, fix: 'write well-formed SVG: one <svg> root, every tag closed'}], parts: [], stats: {parts: 0, accent: 0}};
  }
  const [W, H] = style.box;
  const vb = (svg.attrs.viewBox ?? '').trim().split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb[0] !== 0 || vb[1] !== 0 || vb[2] !== W || vb[3] !== H) {
    err('VIEWBOX', `viewBox is "${svg.attrs.viewBox ?? '(none)'}", must be "0 0 ${W} ${H}"`, `draw on the ${W} x ${H} grid and set viewBox="0 0 ${W} ${H}"`);
  }
  let title: string | undefined;
  const parts: Part[] = []; const boxes: Pt[] = [];

  const styleAttrs = (n: SvgNode) => {
    const a = {...n.attrs};
    for (const decl of (a.style ?? '').split(';')) { const [k, v] = decl.split(':').map((s) => s?.trim()); if (k && v) a[k] = v; }
    return a;
  };

  const visit = (n: SvgNode, ctx: Ctx, idx: number) => {
    const where = `${ctx.where}${ctx.where ? ' > ' : ''}<${n.tag}>#${idx + 1} (line ${n.line})`;
    if (IGNORED.has(n.tag)) { if (n.tag === 'title' && !title) title = n.text.trim(); return; }
    if (n.tag !== 'g' && n.tag !== 'svg' && !SHAPES.has(n.tag)) {
      const why = n.tag === 'text' || n.tag === 'tspan' ? 'on-screen words come from the storyboard so they can be translated; leave a gap and place the label in the scene'
        : n.tag === 'image' ? 'raster images are not line art' : n.tag === 'use' || n.tag === 'defs' || n.tag === 'symbol' ? 'write each shape out in full' : 'the kit renderer draws only path, line, polyline, polygon, circle, ellipse, rect and g';
      err('ELEMENT', `<${n.tag}> is not allowed`, why, where); return;
    }
    const a = styleAttrs(n);
    for (const k of Object.keys(a)) {
      if (PAINT_OK.has(k) || GEOMETRY[n.tag]?.includes(k)) continue;
      if (/^(opacity|fill-opacity|stroke-opacity|stroke-dasharray|filter|mask|clip-path|marker)/.test(k)) err('ATTRIBUTE', `${k} is not supported`, 'line art is solid strokes only: no opacity, dashes, masks, clips or markers', where);
      else if (/^(sodipodi|inkscape|data-name|xml:space)/.test(k) || k.startsWith('xmlns')) continue;
      else warn('ATTRIBUTE', `${k} is ignored`, undefined, where);
    }
    let m = ctx.m; let tf = ctx.tf;
    if (a.transform) {
      try { m = mul(ctx.m, parseTransform(a.transform)); tf = `${ctx.tf} ${a.transform.trim().replace(/\s+/g, ' ')}`.trim(); } catch (e) { err('TRANSFORM', (e as Error).message, 'use translate, rotate, scale or matrix', where); return; }
    }
    if (n.tag === 'svg' && a.transform) err('TRANSFORM', 'transform on <svg> is not allowed', 'move it to a <g>', where);
    const accent = ctx.accent || /\baccent\b/.test(a.class ?? '') || a['data-accent'] != null;
    const fill = a.fill ?? ctx.fill;
    if (a.stroke && !NEUTRAL.test(a.stroke) && !/\baccent\b/.test(a.class ?? '') && !ctx.accent) warn('COLOUR', `stroke="${a.stroke}" is dropped: ink comes from the theme`, 'mark the accent part with class="accent"', where);
    if (a['stroke-width'] && n.tag !== 'svg') warn('STROKE_WIDTH', `stroke-width="${a['stroke-width']}" is dropped: every line has the same weight`, undefined, where);
    const next: Ctx = {m, tf, accent, fill, where: n.tag === 'svg' ? '' : where};
    if (n.tag === 'svg' || n.tag === 'g') { n.children.forEach((c, i) => visit(c, next, i)); return; }
    shape(n, a, next, where);
  };

  const num = (a: Record<string, string>, k: string, where: string, def?: number) => {
    const v = a[k] == null ? def : Number(String(a[k]).replace(/px$/, ''));
    if (v == null || !Number.isFinite(v)) { err('GEOMETRY', `${k} is missing or not a number`, undefined, where); return NaN; }
    return v;
  };

  const shape = (n: SvgNode, a: Record<string, string>, ctx: Ctx, where: string) => {
    const filled = !/^none$/i.test(ctx.fill);
    let p: Part | null = null; let pts: Pt[] = []; let commands = 0;
    switch (n.tag) {
      case 'path': {
        try {
          const segs = parsePath(a.d ?? '');
          if (!segs.length) { err('GEOMETRY', 'empty path', undefined, where); return; }
          commands = segs.length; pts = pathPoints(segs);
          p = {shape: 'path', n: [], d: pathData(segs), accent: ctx.accent, filled, transform: ctx.tf || undefined};
        } catch (e) { err('GEOMETRY', (e as Error).message, undefined, where); return; }
        break;
      }
      case 'line': {
        const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((k) => num(a, k, where, 0));
        pts = [[x1, y1], [x2, y2]];
        p = {shape: 'path', n: [], d: `M ${round(x1)} ${round(y1)} L ${round(x2)} ${round(y2)}`, accent: ctx.accent, filled: false, transform: ctx.tf || undefined}; commands = 2;
        break;
      }
      case 'polyline': case 'polygon': {
        const v = (a.points ?? '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
        if (v.length < 4 || v.length % 2 || v.some((x) => !Number.isFinite(x))) { err('GEOMETRY', 'points needs pairs of numbers', undefined, where); return; }
        for (let i = 0; i < v.length; i += 2) pts.push([v[i], v[i + 1]]);
        p = {shape: 'path', n: [], d: `M ${pts.map(([x, y]) => `${round(x)} ${round(y)}`).join(' L ')}${n.tag === 'polygon' ? ' Z' : ''}`, accent: ctx.accent, filled, transform: ctx.tf || undefined}; commands = pts.length;
        break;
      }
      case 'circle': {
        const [cx, cy, r] = ['cx', 'cy', 'r'].map((k) => num(a, k, where, k === 'r' ? undefined : 0));
        const dot = filled && r <= style.dotRadius;
        pts = dot ? [[cx, cy]] : [[cx - r, cy - r], [cx + r, cy + r]]; // a dot's centre sits in the live area; its radius only counts for clipping
        p = dot ? {shape: 'dot', n: [cx, cy], accent: ctx.accent, filled: true, transform: ctx.tf || undefined} : {shape: 'circle', n: [cx, cy, r], accent: ctx.accent, filled, transform: ctx.tf || undefined};
        break;
      }
      case 'ellipse': {
        const [cx, cy, rx, ry] = ['cx', 'cy', 'rx', 'ry'].map((k) => num(a, k, where, k.startsWith('r') ? undefined : 0));
        pts = [[cx - rx, cy - ry], [cx + rx, cy + ry], [cx - rx, cy + ry], [cx + rx, cy - ry]];
        p = {shape: 'ellipse', n: [cx, cy, rx, ry], accent: ctx.accent, filled, transform: ctx.tf || undefined};
        break;
      }
      case 'rect': {
        const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => num(a, k, where, k.length === 1 ? 0 : undefined));
        const rx = a.rx != null ? num(a, 'rx', where) : a.ry != null ? num(a, 'ry', where) : 0;
        if (a.rx != null && a.ry != null && Number(a.rx) !== Number(a.ry)) warn('GEOMETRY', 'rx and ry differ: the kit rounds corners with rx only', undefined, where);
        pts = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]];
        p = {shape: 'rect', n: rx ? [x, y, w, h, rx] : [x, y, w, h], accent: ctx.accent, filled, transform: ctx.tf || undefined};
        break;
      }
    }
    if (!p || pts.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return;
    if (p.filled && p.shape !== 'dot') {
      if (style.fills !== 'any') err('FILL', `filled ${n.tag} (fill="${ctx.fill}")`, style.fills === 'dots' ? `outline only: set fill="none" (on <svg> for the whole file); only circles up to r ${style.dotRadius} may be filled (dots)` : 'outline only: set fill="none"', where);
    }
    if (p.shape === 'dot' && style.fills === 'none') err('FILL', 'filled dot', 'this style allows no fills', where);
    if (commands > style.maxPathCommands) warn('COMPLEX', `${commands} path commands (max ${style.maxPathCommands})`, 'simplify: fewer, cleaner strokes read better at small sizes', where);
    // Bounds: geometry must sit in the live area; the stroke must not be clipped by the viewBox.
    const world = pts.map((q) => apply(ctx.m, q));
    const b = bbox(world);
    const live = style.live - 0.01;
    if (b.x0 < live || b.y0 < live || b.x1 > W - live || b.y1 > H - live) {
      err('LIVE_AREA', `reaches ${fmtBox(b)}, outside the live area ${style.live}-${W - style.live} x ${style.live}-${H - style.live}`, 'scale or move it inwards: keep a margin so every asset has the same optical size', where);
    }
    const half = p.shape === 'dot' ? DOT_R * scaleOf(ctx.m) : (style.stroke / 2) * scaleOf(ctx.m);
    if (b.x0 - half < -0.01 || b.y0 - half < -0.01 || b.x1 + half > W + 0.01 || b.y1 + half > H + 0.01) err('CLIPPED', 'the stroke is cut off by the viewBox edge', 'move it inwards', where);
    const size = Math.max(b.x1 - b.x0, b.y1 - b.y0);
    if (p.shape !== 'dot' && size < style.minDetail) warn('TINY', `${round(size)} units across (min ${style.minDetail})`, 'drop it or use a dot: it will not read at small sizes', where);
    parts.push(p); boxes.push(...world);
  };

  visit(svg, {m: IDENTITY, tf: '', accent: false, fill: 'black', where: ''}, 0);
  const out = parts.map(formatPart);
  const accent = parts.filter((p) => p.accent).length;
  if (!parts.length && !issues.some((i) => i.level === 'error')) err('EMPTY', 'no shapes', 'draw the object with path, line, circle, rect...');
  if (accent > style.maxAccent) err('ACCENT', `${accent} accent parts (max ${style.maxAccent})`, style.maxAccent ? 'keep class="accent" on the one part the eye should land on' : 'this style has no accent');
  if (parts.length > style.maxParts) warn('PARTS', `${parts.length} parts (max ${style.maxParts})`, 'merge strokes into fewer paths or drop detail');
  const seen = new Set<string>();
  out.forEach((s, i) => { if (seen.has(s)) warn('DUPLICATE', `part ${i + 1} repeats an earlier part`, 'delete it'); seen.add(s); });
  const ok = !issues.some((i) => i.level === 'error');
  return {ok, issues, parts: ok ? out : [], title, stats: {parts: parts.length, accent, bounds: boxes.length ? roundBox(bbox(boxes)) : undefined}};
}

const roundBox = (b: {x0: number; y0: number; x1: number; y1: number}) => ({x0: round(b.x0), y0: round(b.y0), x1: round(b.x1), y1: round(b.y1)});
const fmtBox = (b: {x0: number; y0: number; x1: number; y1: number}) => { const r = roundBox(b); return `x ${r.x0}-${r.x1}, y ${r.y0}-${r.y1}`; };

/** Absolute, rounded path data (H/V become L so every command carries its point). */
function pathData(segs: ReturnType<typeof parsePath>): string {
  const p = (q: Pt) => `${round(q[0])} ${round(q[1])}`;
  return segs.map((s) => {
    switch (s.cmd) {
      case 'Z': return 'Z';
      case 'H': case 'V': return `L ${p(s.pts[0])}`;
      case 'A': return `A ${round(s.pts[1][0])} ${round(s.pts[1][1])} ${round(s.pts[2][0])} ${s.pts[2][1] ? 1 : 0} ${s.pts[3][0] ? 1 : 0} ${p(s.pts[4])}`;
      default: return `${s.cmd} ${s.pts.map(p).join(' ')}`;
    }
  }).join(' ');
}
