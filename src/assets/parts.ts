/**
 * The kit's part format (design-studio video-core `icons/library.ts`): one string per SVG element, so an icon is a
 * short list of strings the Icon component can draw stroke by stroke.
 *   "M ..." path   "c cx cy r" circle   "e cx cy rx ry" ellipse   "r x y w h [rx]" rect   "d cx cy" dot (r 2.4, filled)
 *   prefix "!" accent, "*" filled, "{transform}" SVG transform list. Order of prefixes: {transform} then ! then *.
 * Kept in step with video-core by test/assets.test.ts (fixtures copied from the kit).
 */
export const DOT_R = 2.4;
export type Part = {shape: 'path' | 'circle' | 'ellipse' | 'rect' | 'dot'; n: number[]; d?: string; accent: boolean; filled: boolean; transform?: string};

export const round = (v: number) => {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
};

export function formatPart(p: Part): string {
  const pre = `${p.transform ? `{${p.transform}}` : ''}${p.accent ? '!' : ''}${p.filled && p.shape !== 'dot' ? '*' : ''}`;
  const n = p.n.map(round).join(' ');
  switch (p.shape) {
    case 'path': return `${pre}${p.d}`;
    case 'circle': return `${pre}c ${n}`;
    case 'dot': return `${pre}d ${n}`;
    case 'ellipse': return `${pre}e ${n}`;
    case 'rect': return `${pre}r ${n}`;
  }
}

export function readPart(raw: string): Part {
  let s = raw.trim(); let transform: string | undefined;
  const tm = s.match(/^\{([^}]+)\}/); if (tm) { transform = tm[1]; s = s.slice(tm[0].length).trim(); }
  let accent = false, filled = false;
  while (s[0] === '!' || s[0] === '*') { if (s[0] === '!') accent = true; else filled = true; s = s.slice(1).trim(); }
  const n = s.split(/[\s,]+/).slice(1).map(Number);
  const shape = ({M: 'path', c: 'circle', d: 'dot', e: 'ellipse', r: 'rect'} as const)[s[0] as 'M'];
  if (!shape) throw new Error(`part not understood: ${raw}`);
  return shape === 'path' ? {shape, n: [], d: s, accent, filled, transform} : {shape, n, accent, filled: filled || shape === 'dot', transform};
}

/** Standalone SVG for parts. ink defaults to currentColor so the file takes the surrounding text colour. */
export function partsToSvg(parts: string[], {box = [48, 48] as [number, number], stroke = 3, ink = 'currentColor', accent = '#D02A06', width, title}: {box?: [number, number]; stroke?: number; ink?: string; accent?: string; width?: number; title?: string} = {}) {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const body = parts.map(readPart).map((p) => {
    const col = p.accent ? accent : ink;
    const paint = p.filled ? `fill="${col}" stroke="${p.shape === 'dot' ? 'none' : col}"` : `fill="none" stroke="${col}"`;
    const cls = p.accent ? ' class="accent"' : '';
    const tf = p.transform ? ` transform="${esc(p.transform)}"` : '';
    const [a, b, c, d, e] = p.n.map(round);
    switch (p.shape) {
      case 'path': return `<path d="${p.d}"${cls} ${paint}${tf}/>`;
      case 'circle': return `<circle cx="${a}" cy="${b}" r="${c}"${cls} ${paint}${tf}/>`;
      case 'dot': return `<circle cx="${a}" cy="${b}" r="${DOT_R}"${cls} ${paint}${tf}/>`;
      case 'ellipse': return `<ellipse cx="${a}" cy="${b}" rx="${c}" ry="${d}"${cls} ${paint}${tf}/>`;
      case 'rect': return `<rect x="${a}" y="${b}" width="${c}" height="${d}"${e ? ` rx="${e}"` : ''}${cls} ${paint}${tf}/>`;
    }
  });
  const w = width ?? box[0]; const h = (w * box[1]) / box[0];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box[0]} ${box[1]}" width="${round(w)}" height="${round(h)}" fill="none" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${title ? `<title>${esc(title)}</title>` : ''}\n  ${body.join('\n  ')}\n</svg>\n`;
}
