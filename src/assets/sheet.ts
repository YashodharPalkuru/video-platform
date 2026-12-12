/** Contact sheet: every asset on light and dark grounds, large with its grid, and at 24 / 48 px. One SVG file. Pure. */
import {partsToSvg, round} from './parts';

export type SheetItem = {name: string; kind: string; parts: string[]; box: [number, number]; stroke: number; live: number; note?: string};
export type SheetTheme = {bg: string; ink: string; muted: string; line: string; accent: string};
export const SHEET_THEMES: Record<'light' | 'dark', SheetTheme> = {
  light: {bg: '#F2F2F2', ink: '#000000', muted: '#8A8A8A', line: '#DEDEDE', accent: '#D02A06'},
  dark: {bg: '#111111', ink: '#E8E8E8', muted: '#6E6E6E', line: '#262626', accent: '#FF5438'},
};

const inner = (svg: string) => svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/**
 * Stroke in grid units for a preview drawn `px` wide, as the video renderer (video-core Icon) draws it: icons keep
 * ~8 px at 1080 within 2.2-4 units of 48; wider boxes (diagrams) use the video stroke for a diagram shown 1440 px wide,
 * whatever the preview size. Never under ~1.5 screen px.
 */
export const previewStroke = (box: [number, number], px: number) => {
  const sw = box[0] === 48 ? Math.max(2.2, Math.min(4, (8 * 48) / px)) : (8 * box[0]) / 1440;
  return Math.max(sw, (1.5 * box[0]) / px);
};

export function contactSheet(items: SheetItem[], {title = 'Assets', columns = 4, grid = true}: {title?: string; columns?: number; grid?: boolean} = {}): string {
  const unitW = 440, pad = 20, head = 72;
  // Icons take one column, wide boxes two; icons first so rows stay even.
  const sorted = [...items].sort((a, b) => Number(a.box[0] !== 48) - Number(b.box[0] !== 48));
  const span = (it: SheetItem) => (it.box[0] === 48 ? 1 : Math.min(2, columns));
  const bigOf = (it: SheetItem) => (span(it) === 1 ? 200 : 2 * unitW - 3 * pad - 200);
  const half = (it: SheetItem) => Math.round((bigOf(it) * it.box[1]) / it.box[0]) + 2 * pad;
  const rows: SheetItem[][] = []; let used = columns;
  for (const it of sorted) { if (used + span(it) > columns) { rows.push([]); used = 0; } rows[rows.length - 1].push(it); used += span(it); }
  const rowHalf = rows.map((r) => Math.max(...r.map(half)));
  const W = columns * unitW, H = head + rowHalf.reduce((a, h) => a + 2 * h + 34, 0) + pad;
  const out: string[] = [];
  let y = head;
  rows.forEach((row, ri) => {
    const hh = rowHalf[ri];
    (['light', 'dark'] as const).forEach((mode, mi) => out.push(`<rect x="0" y="${y + mi * hh}" width="${W}" height="${hh}" fill="${SHEET_THEMES[mode].bg}"/>`));
    let x = 0;
    for (const it of row) {
      const big = bigOf(it); const sc = big / it.box[0]; const bh = it.box[1] * sc;
      (['light', 'dark'] as const).forEach((mode, mi) => {
        const t = SHEET_THEMES[mode]; const ox = x + pad, oy = y + mi * hh + pad;
        if (grid && mi === 0) {
          const g: string[] = [];
          const step = it.box[0] <= 64 ? 4 : 20;
          for (let gx = 0; gx <= it.box[0]; gx += step) g.push(`M ${round(gx * sc)} 0 V ${round(bh)}`);
          for (let gy = 0; gy <= it.box[1]; gy += step) g.push(`M 0 ${round(gy * sc)} H ${big}`);
          out.push(`<g transform="translate(${ox} ${oy})"><path d="${g.join(' ')}" stroke="${t.line}" stroke-width="1"/><rect x="${round(it.live * sc)}" y="${round(it.live * sc)}" width="${round((it.box[0] - 2 * it.live) * sc)}" height="${round((it.box[1] - 2 * it.live) * sc)}" fill="none" stroke="${t.muted}" stroke-width="1" stroke-dasharray="4 4"/></g>`);
        }
        const draw = (px: number, gx: number, gy: number) => {
          const s2 = px / it.box[0]; const sw = previewStroke(it.box, px);
          out.push(`<g transform="translate(${gx} ${gy}) scale(${round(s2)})" fill="none" stroke-width="${round(sw)}" stroke-linecap="round" stroke-linejoin="round">${inner(partsToSvg(it.parts, {box: it.box, stroke: sw, ink: t.ink, accent: t.accent}))}</g>`);
        };
        draw(big, ox, oy);
        let sx = ox + big + 28;
        for (const px of it.box[0] === 48 ? [48, 24] : [160]) { draw(px, sx, oy + 8); sx += px + 24; }
      });
      out.push(`<text x="${x + pad}" y="${y + 2 * hh + 22}" font-family="Space Mono, ui-monospace, monospace" font-size="15" fill="#000">${esc(it.name)}</text>`);
      if (it.note) out.push(`<text x="${x + span(it) * unitW - pad}" y="${y + 2 * hh + 22}" text-anchor="end" font-family="Inter, system-ui, sans-serif" font-size="13" fill="#555">${esc(it.note)}</text>`);
      x += span(it) * unitW;
    }
    y += 2 * hh + 34;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="#FFFFFF"/>
<text x="${pad}" y="44" font-family="Space Grotesk, Inter, system-ui, sans-serif" font-size="28" font-weight="500" fill="#000">${esc(title)}</text>
<text x="${W - pad}" y="44" text-anchor="end" font-family="Space Mono, ui-monospace, monospace" font-size="14" fill="#555">${items.length} assets · grid + live area on light · stroke as in video · small sizes at right</text>
${out.join('\n')}
</svg>
`;
}
