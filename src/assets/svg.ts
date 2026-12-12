/**
 * A small, dependency-free reader for the SVG subset line-art assets use. It is strict on purpose: anything it does
 * not understand is reported, never guessed. Not a general SVG/XML parser (no DTDs, CDATA or entities beyond the five
 * XML ones).
 */
export type SvgNode = {tag: string; attrs: Record<string, string>; children: SvgNode[]; text: string; line: number};

const ENT: Record<string, string> = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'"};
const unescape = (s: string) => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, e) => ENT[e]);

/** Parse markup into a tree. Throws with a line number on malformed markup. */
export function parseSvg(src: string): SvgNode {
  const root: SvgNode = {tag: '#root', attrs: {}, children: [], text: '', line: 1};
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/\s*([\w:-]+)\s*>|<([\w:-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)|(<)/g;
  const lineAt = (i: number) => src.slice(0, i).split('\n').length;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1];
    if (m[1]) {
      if (top.tag !== m[1]) throw new Error(`line ${lineAt(m.index)}: </${m[1]}> does not close <${top.tag}>`);
      stack.pop();
    } else if (m[2]) {
      const attrs: Record<string, string> = {};
      for (const a of m[3].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = unescape(a[2] ?? a[3]);
      const node: SvgNode = {tag: m[2], attrs, children: [], text: '', line: lineAt(m.index)};
      top.children.push(node);
      if (!m[4]) stack.push(node);
    } else if (m[5] !== undefined) {
      top.text += unescape(m[5]);
    } else if (m[6]) {
      throw new Error(`line ${lineAt(m.index)}: malformed tag`);
    }
  }
  if (stack.length > 1) throw new Error(`<${stack[stack.length - 1].tag}> is never closed`);
  const svg = root.children.find((c) => c.tag === 'svg');
  if (!svg || root.children.length !== 1) throw new Error('the file must hold exactly one <svg> element');
  return svg;
}

// ---------- geometry ----------
export type Pt = [number, number];
/** Affine matrix [a b c d e f] as in SVG: x' = a x + c y + e, y' = b x + d y + f. */
export type Mat = [number, number, number, number, number, number];
export const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];
export const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
export const apply = (m: Mat, [x, y]: Pt): Pt => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
/** Uniform scale a matrix applies to lengths (stroke width); geometric mean for non-uniform scales. */
export const scaleOf = (m: Mat) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

/** Parse an SVG transform list. Throws on anything else. */
export function parseTransform(s: string): Mat {
  let out = IDENTITY;
  const body = s.trim();
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)\s*,?\s*/gy;
  let m: RegExpExecArray | null; let used = 0;
  while ((m = re.exec(body))) {
    used = re.lastIndex;
    const n = m[2].trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (n.some((v) => !Number.isFinite(v))) throw new Error(`bad number in ${m[0].trim()}`);
    const rad = (a: number) => (a * Math.PI) / 180;
    let t: Mat;
    switch (m[1]) {
      case 'matrix': if (n.length !== 6) throw new Error('matrix() takes 6 numbers'); t = n as Mat; break;
      case 'translate': t = [1, 0, 0, 1, n[0] ?? 0, n[1] ?? 0]; break;
      case 'scale': t = [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0]; break;
      case 'rotate': {
        const c = Math.cos(rad(n[0] ?? 0)), si = Math.sin(rad(n[0] ?? 0));
        const r: Mat = [c, si, -si, c, 0, 0];
        t = n.length === 3 ? mul(mul([1, 0, 0, 1, n[1], n[2]], r), [1, 0, 0, 1, -n[1], -n[2]]) : r; break;
      }
      case 'skewX': t = [1, 0, Math.tan(rad(n[0] ?? 0)), 1, 0, 0]; break;
      default: t = [1, Math.tan(rad(n[0] ?? 0)), 0, 1, 0, 0];
    }
    out = mul(out, t);
  }
  if (used !== body.length) throw new Error(`transform not understood: "${s}"`);
  return out;
}

/** Tokenise path data into commands with absolute numbers. Throws on malformed data. */
export type Seg = {cmd: string; pts: Pt[]};
const ARGS: Record<string, number> = {M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0};
export function parsePath(d: string): Seg[] {
  const tokens = d.match(/[MLHVCSQTAZmlhvcsqtaz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? [];
  if (tokens.join('').length < d.replace(/[\s,]/g, '').length) throw new Error(`path data has characters it cannot read: "${d.slice(0, 40)}"`);
  const segs: Seg[] = []; let i = 0; let cmd = ''; let cur: Pt = [0, 0]; let start: Pt = [0, 0];
  const num = () => { const v = Number(tokens[i++]); if (!Number.isFinite(v)) throw new Error('path data ends early'); return v; };
  while (i < tokens.length) {
    if (/[a-z]/i.test(tokens[i])) cmd = tokens[i++];
    else if (!cmd) throw new Error('path data must start with M');
    const C = cmd.toUpperCase(); const rel = cmd !== C;
    if (!segs.length && C !== 'M') throw new Error('path data must start with M');
    if (C === 'Z') { segs.push({cmd: 'Z', pts: [start]}); cur = start; continue; }
    const n = Array.from({length: ARGS[C]}, num);
    const P = (x: number, y: number): Pt => (rel ? [cur[0] + x, cur[1] + y] : [x, y]);
    let pts: Pt[];
    switch (C) {
      case 'H': pts = [[rel ? cur[0] + n[0] : n[0], cur[1]]]; break;
      case 'V': pts = [[cur[0], rel ? cur[1] + n[0] : n[0]]]; break;
      case 'A': pts = [[n[0], n[1]], [n[2], n[3]], [n[4], 0], P(n[5], n[6])]; break; // [rx ry] [rotation large-arc] [sweep] end; start added below
      default: pts = []; for (let k = 0; k < n.length; k += 2) pts.push(P(n[k], n[k + 1]));
    }
    segs.push({cmd: C, pts});
    if (C === 'A') segs[segs.length - 1].pts.unshift(cur);
    cur = pts[pts.length - 1];
    if (C === 'M') { start = cur; cmd = rel ? 'l' : 'L'; }
  }
  return segs;
}

/** Points along the drawn path: endpoints plus sampled curves and arcs (control points are not on the line). */
export function pathPoints(segs: Seg[]): Pt[] {
  const out: Pt[] = []; let cur: Pt = [0, 0]; let lastCtl: Pt | null = null; let lastCmd = '';
  const bez = (ps: Pt[]) => { for (let k = 1; k <= 16; k++) out.push(bezierAt(ps, k / 16)); };
  for (const s of segs) {
    if (s.cmd === 'A') { out.push(...arcPoints(s.pts[0], s.pts[1][0], s.pts[1][1], s.pts[2][0], s.pts[2][1], s.pts[3][0], s.pts[4])); cur = s.pts[4]; lastCtl = null; lastCmd = 'A'; continue; }
    const refl = (ok: boolean): Pt => (ok && lastCtl ? [2 * cur[0] - lastCtl[0], 2 * cur[1] - lastCtl[1]] : cur);
    switch (s.cmd) {
      case 'C': bez([cur, ...s.pts]); lastCtl = s.pts[1]; break;
      case 'S': { const c1 = refl(lastCmd === 'C' || lastCmd === 'S'); bez([cur, c1, ...s.pts]); lastCtl = s.pts[0]; break; }
      case 'Q': bez([cur, ...s.pts]); lastCtl = s.pts[0]; break;
      case 'T': { const c = refl(lastCmd === 'Q' || lastCmd === 'T'); bez([cur, c, s.pts[0]]); lastCtl = c; break; }
      default: out.push(...s.pts); lastCtl = null;
    }
    cur = s.pts[s.pts.length - 1]; lastCmd = s.cmd;
  }
  return out;
}
const bezierAt = (ps: Pt[], t: number): Pt => {
  let q = ps;
  while (q.length > 1) q = q.slice(1).map((p, i) => [q[i][0] + (p[0] - q[i][0]) * t, q[i][1] + (p[1] - q[i][1]) * t] as Pt);
  return q[0];
};

/** Sample an SVG elliptical arc (endpoint parameterisation, SVG spec F.6.5). */
function arcPoints(p0: Pt, rx: number, ry: number, rotDeg: number, large: number, sweep: number, p1: Pt): Pt[] {
  rx = Math.abs(rx); ry = Math.abs(ry);
  if (!rx || !ry) return [p0, p1];
  const phi = (rotDeg * Math.PI) / 180, cp = Math.cos(phi), sp = Math.sin(phi);
  const dx = (p0[0] - p1[0]) / 2, dy = (p0[1] - p1[1]) / 2;
  const x1 = cp * dx + sp * dy, y1 = -sp * dx + cp * dy;
  const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const co = (large !== sweep ? 1 : -1) * Math.sqrt(Math.max(0, num / (rx * rx * y1 * y1 + ry * ry * x1 * x1)));
  const cx1 = (co * rx * y1) / ry, cy1 = (-co * ry * x1) / rx;
  const cx = cp * cx1 - sp * cy1 + (p0[0] + p1[0]) / 2, cy = sp * cx1 + cp * cy1 + (p0[1] + p1[1]) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI; else if (sweep && dt < 0) dt += 2 * Math.PI;
  const out: Pt[] = [];
  for (let k = 0; k <= 24; k++) {
    const t = t1 + (dt * k) / 24;
    out.push([cx + rx * Math.cos(t) * cp - ry * Math.sin(t) * sp, cy + rx * Math.cos(t) * sp + ry * Math.sin(t) * cp]);
  }
  return out;
}

export type Box = {x0: number; y0: number; x1: number; y1: number};
export const bbox = (pts: Pt[]): Box => pts.reduce((b, [x, y]) => ({x0: Math.min(b.x0, x), y0: Math.min(b.y0, y), x1: Math.max(b.x1, x), y1: Math.max(b.y1, y)}), {x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity});
