/* The comic-book drawing kit (video-platform style "comic"). Flat ink-and-paper panels on a dark page, halftone
   shading, hand lettering, caption boxes, bursts and speed lines. Palette: ink, cream paper, navy, one red.
   Import it in a scene file:  import {Page, Panel, Say, Cap, ...} from './styles/comic/kit';
   Timing comes from the voice:  import {useT, useWhen, useDuration, ease, ramp, smooth, clamp} from './styles/comic/time';
   Platform file: copied into the channel by `vp explainer style <slug> --use comic`; `--use comic --update` refreshes it.
   Don't edit it in the channel (an update would overwrite it): put channel pieces (your hero) in your own files. */
import React from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {clamp, ease, ramp} from './time';

export const INK = '#15100c', PAPER = '#f3ead6', PAPER2 = '#e2d3b0', NAVY = '#1a2438', NAVY2 = '#2b3b5e', PAGE = '#0b101c';
export const RED = '#d4553f', RED_DK = '#8e2f20', WHITE = '#fffaf0', SHADOW = '#03050a';
export const LETTER = '"Avenir Next Condensed", "Arial Narrow", Impact, sans-serif';
export const TYPE = '"American Typewriter", "Courier New", monospace';
export const rnd = (i: number) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };

/** back-out ease: 0 → a little past 1 → 1 (the comic "pop") */
export const pop = (t: number, at: number, d = 0.32) => {
  const u = clamp((t - at) / d); if (u <= 0) return 0;
  const c1 = 2.2, c3 = c1 + 1, x = u - 1; return 1 + c3 * x * x * x + c1 * x * x;
};
/** on at `at`, off after `hold` */
export const blink = (t: number, at: number, hold: number, d = 0.12) => ramp(t, at, d) * (1 - ramp(t, at + hold, d));


// ---------------------------------------------------------------- shared art
export const Defs: React.FC = () => (
  <svg width={0} height={0} style={{position: 'absolute'}}>
    <defs>
      <pattern id="dotN" width={14} height={14} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx={7} cy={7} r={3} fill={NAVY2} /></pattern>
      <pattern id="dotI" width={11} height={11} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx={5.5} cy={5.5} r={2.3} fill={INK} /></pattern>
      <pattern id="dotR" width={9} height={9} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx={4.5} cy={4.5} r={2.2} fill={RED_DK} /></pattern>
      <pattern id="dotP" width={16} height={16} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx={8} cy={8} r={2.6} fill={'#141c30'} /></pattern>
      <radialGradient id="shadeG" cx="0.3" cy="0.28" r="0.9"><stop offset="0.42" stopColor="black" /><stop offset="0.95" stopColor="white" /></radialGradient>
      <mask id="ballShade" maskContentUnits="objectBoundingBox"><rect width={1} height={1} fill="url(#shadeG)" /></mask>
      <linearGradient id="fadeDown" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="white" /><stop offset="1" stopColor="black" /></linearGradient>
      <mask id="topFade" maskContentUnits="objectBoundingBox"><rect width={1} height={1} fill="url(#fadeDown)" /></mask>
      <linearGradient id="fadeUp" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="white" /><stop offset="1" stopColor="black" /></linearGradient>
      <mask id="botFade" maskContentUnits="objectBoundingBox"><rect width={1} height={1} fill="url(#fadeUp)" /></mask>
    </defs>
  </svg>
);

/** Print texture as a tiny SVG noise tile: grain moves every frame, paper stays still. */
const noise = (f: number) => `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${f}' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`)}")`;
const GRAIN = noise(0.85), PAPER_TEX = noise(0.04);

/**
 * The finish that makes a panel feel printed and shot: a slow living camera (push plus a small sway), a warm key
 * light from the top left, paper texture, a soft vignette and moving grain. Every scene gets it through Page;
 * finish={false} turns it off (e.g. for a still you will layer elsewhere).
 */
export const Finish: React.FC<{children?: React.ReactNode; on?: boolean}> = ({children, on = true}) => {
  const frame = useCurrentFrame(), {fps} = useVideoConfig(), t = frame / fps;
  if (!on) return <>{children}</>;
  const sx = Math.sin(t * 0.7) * 0.6 + Math.sin(t * 1.3 + 2) * 0.4, sy = Math.sin(t * 0.9 + 1) * 0.6 + Math.sin(t * 1.7 + 3) * 0.4;
  const drift = `translate(${(sx * 4).toFixed(2)}px, ${(sy * 3).toFixed(2)}px) scale(${(1.02 + 0.006 * t).toFixed(4)}) rotate(${(sx * 0.07).toFixed(3)}deg)`;
  const gx = Math.floor(rnd(frame * 2) * 300), gy = Math.floor(rnd(frame * 2 + 1) * 300);
  return (
    <AbsoluteFill style={{overflow: 'hidden'}}>
      <AbsoluteFill style={{transform: drift}}>{children}</AbsoluteFill>
      <AbsoluteFill style={{background: 'radial-gradient(circle at 28% 18%, #fff1cf 0%, transparent 60%)', mixBlendMode: 'soft-light', opacity: 0.45}} />
      <AbsoluteFill style={{backgroundImage: PAPER_TEX, backgroundSize: '900px 900px', mixBlendMode: 'multiply', opacity: 0.14}} />
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 48%, transparent 55%, rgba(0,0,0,0.9) 135%)', opacity: 0.4}} />
      <AbsoluteFill style={{backgroundImage: GRAIN, backgroundPosition: `${gx}px ${gy}px`, mixBlendMode: 'overlay', opacity: 0.16}} />
    </AbsoluteFill>
  );
};

/** The dark page behind the panels, with a faint halftone so it reads as print, under the comic finish. */
export const Page: React.FC<{children?: React.ReactNode; zoom?: number; ox?: number; oy?: number; finish?: boolean}> = ({children, zoom = 1, ox = 50, oy = 50, finish = true}) => (
  <Finish on={finish}>
    <AbsoluteFill style={{background: PAGE, overflow: 'hidden'}}>
      <Defs />
      <svg width={1920} height={1080} style={{position: 'absolute', left: 0, top: 0}}><rect width={1920} height={1080} fill="url(#dotP)" /></svg>
      <AbsoluteFill style={{transform: `scale(${zoom})`, transformOrigin: `${ox}% ${oy}%`}}>{children}</AbsoluteFill>
    </AbsoluteFill>
  </Finish>
);

/** A comic panel: thick ink border, cream outline against the dark page, hard drop shadow. Children are SVG in panel
    coordinates (w − 16 by h − 16). */
export const Panel: React.FC<{x: number; y: number; w: number; h: number; t: number; at?: number; rot?: number; bg?: string;
  from?: 'pop' | 'left' | 'right' | 'none'; dim?: number; children?: React.ReactNode}> =
  ({x, y, w, h, t, at = 0, rot = 0, bg = PAPER, from = 'pop', dim = 0, children}) => {
    const p = from === 'none' ? 1 : from === 'pop' ? pop(t, at, 0.34) : ease((t - at) / 0.34);
    if (p <= 0) return null;
    const s = from === 'pop' ? 0.82 + 0.18 * p : 1;
    const dx = from === 'left' ? -(1 - p) * 1500 : from === 'right' ? (1 - p) * 1500 : 0;
    return (
      <div style={{position: 'absolute', left: x, top: y, width: w, height: h, transform: `translateX(${dx}px) rotate(${rot}deg) scale(${s})`,
        transformOrigin: '50% 50%', opacity: from === 'pop' ? clamp(p * 3) : 1}}>
        <div style={{position: 'absolute', left: 16, top: 16, width: w, height: h, background: SHADOW}} />
        <div style={{position: 'absolute', left: 0, top: 0, width: w, height: h, background: bg, border: `8px solid ${INK}`, outline: `4px solid ${PAPER2}`,
          overflow: 'hidden', boxSizing: 'border-box'}}>
          <svg width={w - 16} height={h - 16} viewBox={`0 0 ${w - 16} ${h - 16}`} style={{position: 'absolute', left: 0, top: 0}}>{children}</svg>
          {dim > 0 && <div style={{position: 'absolute', inset: 0, background: PAGE, opacity: dim}} />}
        </div>
      </div>
    );
  };

/** Hand lettering: heavy condensed caps with an ink outline and an offset shadow. `p` scales it in (pop). */
export const Say: React.FC<{x: number; y: number; text: string; size: number; p: number; fill?: string; stroke?: string; shade?: string;
  rot?: number; skew?: number; anchor?: 'start' | 'middle' | 'end'; italic?: boolean; font?: string; weight?: number; op?: number}> =
  ({x, y, text, size, p, fill = INK, stroke = WHITE, shade = INK, rot = 0, skew = 0, anchor = 'middle', italic = false, font = LETTER, weight = 800, op = 1}) => {
    if (p <= 0 || op <= 0) return null;
    const common = {textAnchor: anchor, dominantBaseline: 'central' as const, fontFamily: font, fontWeight: weight, fontSize: size,
      fontStyle: italic ? 'italic' : 'normal', strokeLinejoin: 'round' as const, letterSpacing: size * 0.02};
    return (
      <g transform={`translate(${x} ${y}) rotate(${rot}) skewX(${skew}) scale(${p})`} opacity={clamp(p * 3) * op}>
        <text {...common} x={size * 0.07} y={size * 0.07} fill={shade} stroke={shade} strokeWidth={size * 0.17}>{text}</text>
        <text {...common} fill={fill} stroke={stroke} strokeWidth={size * 0.17} paintOrder="stroke">{text}</text>
        <text {...common} fill={fill}>{text}</text>
      </g>
    );
  };

/** A caption box (the narrator's box in a comic). */
export const Caption: React.FC<{x: number; y: number; w: number; h: number; text: string; size: number; p: number; rot?: number; fill?: string; color?: string}> =
  ({x, y, w, h, text, size, p, rot = 0, fill = PAPER2, color = INK}) => p <= 0 ? null : (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${p})`} opacity={clamp(p * 3)}>
      <rect x={-w / 2 + 10} y={-h / 2 + 10} width={w} height={h} fill={INK} />
      <rect x={-w / 2} y={-h / 2} width={w} height={h} fill={fill} stroke={INK} strokeWidth={7} />
      <text textAnchor="middle" dominantBaseline="central" fontFamily={LETTER} fontWeight={800} fontSize={size} fill={color} letterSpacing={size * 0.03}>{text}</text>
    </g>
  );

const burstPts = (rx: number, ry: number, n: number, seed: number, inner = 0.74) => Array.from({length: n * 2}, (_, i) => {
  const a = (i / (n * 2)) * Math.PI * 2, k = i % 2 ? inner * (0.9 + 0.2 * rnd(seed + i)) : 0.92 + 0.16 * rnd(seed + i);
  return `${(Math.cos(a) * rx * k).toFixed(1)},${(Math.sin(a) * ry * k).toFixed(1)}`;
}).join(' ');
/** A jagged burst balloon. */
export const Burst: React.FC<{x: number; y: number; rx: number; ry: number; p: number; fill?: string; n?: number; seed?: number; rot?: number; inner?: number}> =
  ({x, y, rx, ry, p, fill = PAPER, n = 14, seed = 1, rot = 0, inner = 0.74}) => p <= 0 ? null : (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${p})`} opacity={clamp(p * 3)}>
      <polygon points={burstPts(rx, ry, n, seed, inner)} transform="translate(12 12)" fill={INK} />
      <polygon points={burstPts(rx, ry, n, seed, inner)} fill={fill} stroke={INK} strokeWidth={8} strokeLinejoin="round" />
    </g>
  );

/** Radial speed lines: thin at the centre end, thick at the outside, drifting outward. */
export const Rays: React.FC<{cx: number; cy: number; r0: number; r1: number; t: number; n?: number; color?: string; op?: number; w?: number; seed?: number; speed?: number}> =
  ({cx, cy, r0, r1, t, n = 48, color = INK, op = 1, w = 14, seed = 3, speed = 0.6}) => op <= 0 ? null : (
    <g opacity={op}>{Array.from({length: n}, (_, i) => {
      const a = (i / n) * Math.PI * 2 + (rnd(seed + i) - 0.5) * 0.12;
      const ph = (t * speed + rnd(seed + i + 99)) % 1;
      const a0 = r0 + (r1 - r0) * 0.25 * ph, len = (r1 - r0) * (0.35 + 0.45 * rnd(seed + i + 7)), ww = w * (0.4 + rnd(seed + i + 3));
      const c = Math.cos(a), s = Math.sin(a), nx = -s, ny = c, b = a0 + len;
      return <polygon key={i} fill={color} points={`${cx + c * a0},${cy + s * a0} ${cx + c * b + nx * ww / 2},${cy + s * b + ny * ww / 2} ${cx + c * b - nx * ww / 2},${cy + s * b - ny * ww / 2}`} />;
    })}</g>
  );

/** Parallel speed lines along angle `deg`, streaming past. */
export const Streaks: React.FC<{w: number; h: number; deg: number; t: number; n?: number; color?: string; op?: number; speed?: number; seed?: number}> =
  ({w, h, deg, t, n = 40, color = PAPER, op = 1, speed = 2.2, seed = 11}) => {
    if (op <= 0) return null;
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), D = Math.hypot(w, h);
    return <g opacity={op}>{Array.from({length: n}, (_, i) => {
      const off = (rnd(seed + i) - 0.5) * D * 1.1, len = 120 + 380 * rnd(seed + i + 5);
      const along = ((t * speed + rnd(seed + i + 9)) % 1) * (D + len) - D / 2 - len;
      const x0 = w / 2 + c * along - s * off, y0 = h / 2 + s * along + c * off;
      return <line key={i} x1={x0} y1={y0} x2={x0 + c * len} y2={y0 + s * len} stroke={color} strokeWidth={3 + 7 * rnd(seed + i + 2)} strokeLinecap="round" />;
    })}</g>;
  };

/** A comic ball (ink outline, halftone shade, a white shine): a stand-in hero. A channel with its own hero draws it in its own file. */
export const Ball: React.FC<{x: number; y: number; r?: number; sx?: number; sy?: number; plate?: boolean; shadow?: boolean}> =
  ({x, y, r = 60, sx = 1, sy = 1, plate = false, shadow = true}) => (
    <g transform={`translate(${x} ${y})`}>
      {shadow && <ellipse cx={0} cy={r * 1.08} rx={r * 0.85 * sx} ry={r * 0.16} fill={INK} opacity={0.35} />}
      <g transform={`translate(0 ${r * (1 - sy)}) scale(${sx} ${sy})`}>
        {plate && <g transform={`translate(${-r * 0.98} ${r * 0.05}) rotate(-6)`}>
          <rect x={-r * 0.3} y={-r * 0.62} width={r * 0.52} height={r * 1.24} rx={r * 0.08} fill={INK} />
          {[0, 1, 2].map((k) => <circle key={k} cx={-r * 0.04} cy={-r * 0.38 + k * r * 0.38} r={r * 0.12} fill="none" stroke={PAPER2} strokeWidth={r * 0.05} />)}
        </g>}
        <circle r={r} fill={RED} />
        <circle r={r} fill="url(#dotR)" mask="url(#ballShade)" />
        <circle r={r} fill="none" stroke={INK} strokeWidth={Math.max(4, r * 0.11)} />
        <ellipse cx={-r * 0.36} cy={-r * 0.42} rx={r * 0.27} ry={r * 0.15} transform={`rotate(-38 ${-r * 0.36} ${-r * 0.42})`} fill={WHITE} />
        <circle cx={-r * 0.02} cy={-r * 0.62} r={r * 0.06} fill={WHITE} />
      </g>
    </g>
  );

/** A signpost: ground at (x, y); grows up with `p`; the plate is written with `text` once `tp` > 0. */
export const Sign: React.FC<{x: number; y: number; p: number; text: string; tp: number; size?: number; h?: number; pw?: number; post?: string}> =
  ({x, y, p, text, tp, size = 64, h = 190, pw = 230, post = INK}) => p <= 0 ? null : (
    <g transform={`translate(${x} ${y}) scale(1 ${p})`}>
      <ellipse cx={0} cy={4} rx={40} ry={9} fill={INK} opacity={0.3} />
      <line x1={0} y1={0} x2={0} y2={-h} stroke={INK} strokeWidth={16} strokeLinecap="round" />
      <line x1={0} y1={0} x2={0} y2={-h} stroke={post} strokeWidth={8} strokeLinecap="round" />
      <g transform={`translate(0 ${-h - 50})`}>
        <rect x={-pw / 2 + 9} y={-50 + 9} width={pw} height={100} fill={INK} />
        <rect x={-pw / 2} y={-50} width={pw} height={100} fill={PAPER} stroke={INK} strokeWidth={7} />
        {tp > 0 && <g transform={`scale(${tp})`} opacity={clamp(tp * 3)}>
          <text textAnchor="middle" dominantBaseline="central" fontFamily={LETTER} fontWeight={800} fontSize={size} fill={INK} letterSpacing={2}>{text}</text>
        </g>}
      </g>
    </g>
  );

export const Clock: React.FC<{x: number; y: number; r: number; hour: number; min: number; face?: string}> = ({x, y, r, hour, min, face = PAPER}) => (
  <g transform={`translate(${x} ${y})`}>
    <circle r={r} cx={10} cy={10} fill={INK} />
    <circle r={r} fill={face} stroke={INK} strokeWidth={Math.max(5, r * 0.07)} />
    {Array.from({length: 12}, (_, i) => { const a = (i / 12) * Math.PI * 2, k = i % 3 ? 0.86 : 0.78;
      return <line key={i} x1={Math.sin(a) * r * k} y1={-Math.cos(a) * r * k} x2={Math.sin(a) * r * 0.94} y2={-Math.cos(a) * r * 0.94} stroke={INK} strokeWidth={Math.max(2, r * (i % 3 ? 0.025 : 0.05))} strokeLinecap="round" />; })}
    <line x1={0} y1={0} x2={Math.sin((hour * Math.PI) / 180) * r * 0.5} y2={-Math.cos((hour * Math.PI) / 180) * r * 0.5} stroke={INK} strokeWidth={Math.max(4, r * 0.08)} strokeLinecap="round" />
    <line x1={0} y1={0} x2={Math.sin((min * Math.PI) / 180) * r * 0.8} y2={-Math.cos((min * Math.PI) / 180) * r * 0.8} stroke={RED} strokeWidth={Math.max(3, r * 0.05)} strokeLinecap="round" />
    <circle r={Math.max(4, r * 0.07)} fill={INK} />
  </g>
);

/** A road drawn as a thick ink-edged ribbon through sampled points, revealed from its start by `u`; `ticks` marks
    one per year across it. */
export type P2 = [number, number];
export const Ribbon: React.FC<{pts: P2[]; u: number; color: string; w?: number; ticks?: number; tickColor?: string; glow?: boolean}> =
  ({pts, u, color, w = 62, ticks = 0, tickColor = INK, glow = false}) => {
    if (u <= 0) return null;
    const n = pts.length - 1, f = clamp(u) * n, k = Math.floor(f);
    const cut = pts.slice(0, k + 1);
    if (k < n) { const a = pts[k], b = pts[k + 1], r = f - k; cut.push([a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r]); }
    const d = cut.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    const at = (s: number): [P2, P2] => { const g = s * n, i = Math.min(n - 1, Math.floor(g)), r = g - i, a = pts[i], b = pts[i + 1];
      return [[a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r], [b[0] - a[0], b[1] - a[1]]]; };
    return (
      <g>
        {glow && <polyline points={d} fill="none" stroke={color} strokeWidth={w * 2.1} strokeLinecap="round" strokeLinejoin="round" opacity={0.22} />}
        <polyline points={d} fill="none" stroke={INK} strokeWidth={w + 16} strokeLinecap="round" strokeLinejoin="round" />
        <polyline points={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
        {Array.from({length: ticks}, (_, i) => {
          const s = (i + 0.5) / ticks; if (s > u) return null;
          const [p, dv] = at(s), L = Math.hypot(dv[0], dv[1]) || 1, nx = -dv[1] / L, ny = dv[0] / L, hw = w * 0.32;
          return <line key={i} x1={p[0] - nx * hw} y1={p[1] - ny * hw} x2={p[0] + nx * hw} y2={p[1] + ny * hw} stroke={tickColor} strokeWidth={4} strokeLinecap="round" />;
        })}
      </g>
    );
  };

// page frame for the big single panel (the left 300 px stay clear for the shelf)
export const PX = 330, PY = 80, PW = 1500, PH = 920, IW = PW - 16, IH = PH - 16;

export const lerp2 = (a: P2, b: P2, u: number): P2 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
export const along = (pts: P2[], u: number): P2 => { const n = pts.length - 1, f = clamp(u) * n, k = Math.min(n - 1, Math.floor(f)); return lerp2(pts[k], pts[k + 1], f - k); };
// measured on renders: heavy caps run ~0.56 em per character (W, M wider), so size boxes at 0.58 em + padding
export const capW = (text: string, size: number) => text.length * size * 0.58 + 80;
/** a narrator caption that fades out after `off` */
export const Cap: React.FC<{x: number; y: number; text: string; size?: number; t: number; on: number; off?: number; fill?: string; color?: string; rot?: number}> =
  ({x, y, text, size = 64, t, on, off = 99, fill = PAPER2, color = INK, rot = -1.5}) => {
    const op = 1 - ramp(t, off, 0.25);
    return op <= 0 ? null : <g opacity={op}><Caption x={x} y={y} w={capW(text, size)} h={size * 1.6} text={text} size={size} p={pop(t, on, 0.3)} rot={rot} fill={fill} color={color} /></g>;
  };

/** A weight dial: cream face, red arc = the weight (0..1). */
export const Dial: React.FC<{x: number; y: number; r: number; w: number}> = ({x, y, r, w}) => {
  const rr = r * 0.74, a1 = -Math.PI / 2 + 2 * Math.PI * w;
  return (
    <g>
      <circle cx={x + 8} cy={y + 8} r={r} fill={INK} />
      <circle cx={x} cy={y} r={r} fill={PAPER} stroke={INK} strokeWidth={7} />
      <circle cx={x} cy={y} r={rr} fill="none" stroke={PAPER2} strokeWidth={r * 0.2} />
      <path d={`M ${x} ${y - rr} A ${rr} ${rr} 0 ${w > 0.5 ? 1 : 0} 1 ${x + Math.cos(a1) * rr} ${y + Math.sin(a1) * rr}`} fill="none" stroke={RED} strokeWidth={r * 0.22} />
      <circle cx={x} cy={y} r={r * 0.1} fill={INK} />
    </g>
  );
};
