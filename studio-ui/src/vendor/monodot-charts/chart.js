// Copied from design-studio packages/react/src/chart.js @ 577e355 by scripts/vendor-monodot-charts.mjs. Do not edit here.
// Chart colour helpers. Colours come from CSS variables (--chart-cat-1 ...), so they follow the theme.
// Colour is never the only channel: each series also gets a dash pattern and a marker shape.
// Rules and the CI colour gate: docs/charts.md.
const DASH = [undefined, '6 4', '2 3', '10 3 2 3', '1 4', '12 4'];
const MARK = ['circle', 'square', 'triangle', 'diamond', 'cross', 'plus'];
/** Style for series i (0-based), max 6. A 7th series is never a new colour: fold into "Other" or use small multiples. */
export function seriesStyle(i) {
  if (!Number.isInteger(i) || i < 0 || i > 5) throw new RangeError('Monodot charts support 6 series. Fold the rest into "Other" or use small multiples.');
  return { color: `var(--chart-cat-${i + 1})`, dash: DASH[i], marker: MARK[i] };
}
/** Default palette: up to 3 grey series (i 0-2) plus one red highlight. Never mix with seriesStyle colours. */
export function monoStyle(i) {
  if (!Number.isInteger(i) || i < 0 || i > 2) throw new RangeError('Mono charts support 3 grey series plus highlight. Use seriesStyle for more.');
  return { color: `var(--chart-mono-${i + 1})`, dash: DASH[i], marker: MARK[i] };
}
/** The one red signal: a single series or point the reader must see. */
export const highlight = 'var(--chart-highlight)';
/** Folded "Other" series after the last categorical slot. */
export const other = 'var(--chart-other)';
/** CSS colour for step k (1-7) of the neutral magnitude ramp. Dark mode flips so more = lighter. */
export const sequential = (k) => `var(--chart-seq-${Math.min(7, Math.max(1, Math.round(k)))})`;
/**
 * Colour for a signed value: negative red arm, positive blue arm, zero grey.
 * Without max: the strongest step of each arm. With max (> 0): 3 steps per arm by |v| / max.
 */
export function diverging(v, max) {
  if (v === 0 || !Number.isFinite(v)) return 'var(--chart-div-mid)';
  const side = v < 0 ? 'neg' : 'pos';
  if (!(max > 0)) return `var(--chart-div-${side})`;
  const step = Math.min(3, Math.max(1, Math.ceil((Math.abs(v) / max) * 3)));
  return `var(--chart-div-${side}-${step})`;
}
/** Chart chrome: gridline, axis/baseline, label text. */
export const chrome = { grid: 'var(--chart-grid)', axis: 'var(--chart-axis)', label: 'var(--chart-label)' };
