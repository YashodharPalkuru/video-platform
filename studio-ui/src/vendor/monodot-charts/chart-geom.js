// Copied from design-studio packages/react/src/chart-geom.js @ 577e355 by scripts/vendor-monodot-charts.mjs. Do not edit here.
// Chart geometry shared by the web (charts.js) and React Native chart components. Pure functions, no DOM, no React.

/** Round ticks covering [min, max]: about `count` steps of 1, 2, 2.5 or 5 x 10^n. Always includes 0 when the data does. */
export function niceTicks(min, max, count = 4) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) { if (min === 0) return [0, 1]; min = Math.min(0, min); max = Math.max(0, max); }
  const raw = (max - min) / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const lo = Math.floor(min / step) * step; const hi = Math.ceil(max / step) * step;
  const out = []; for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v / step) * step);
  return out;
}

/** Linear scale. */
export const linear = (d0, d1, r0, r1) => (v) => (d1 === d0 ? (r0 + r1) / 2 : r0 + ((v - d0) / (d1 - d0)) * (r1 - r0));

/** Value range of the given keys across rows, including 0 (bars and areas start at zero). */
export function extent(rows, keys, { zero = true } = {}) {
  let lo = zero ? 0 : Infinity; let hi = zero ? 0 : -Infinity;
  for (const r of rows) for (const k of keys) { const v = Number(r[k]); if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } }
  if (lo === Infinity) return [0, 1];
  return [lo, hi];
}

/** SVG path through points [[x, y]...]; skips gaps (null y). */
export function linePath(pts) {
  let d = ''; let pen = false;
  for (const [x, y] of pts) { if (y == null || !Number.isFinite(y)) { pen = false; continue; } d += (pen ? 'L' : 'M') + r2(x) + ' ' + r2(y); pen = true; }
  return d;
}
/** Closed area under a line down to baseline y0. */
export function areaPath(pts, y0) {
  const ok = pts.filter(([, y]) => y != null && Number.isFinite(y));
  if (!ok.length) return '';
  return linePath(ok) + 'L' + r2(ok[ok.length - 1][0]) + ' ' + r2(y0) + 'L' + r2(ok[0][0]) + ' ' + r2(y0) + 'Z';
}
const r2 = (n) => Math.round(n * 100) / 100;

/** Donut slice path from angle a0 to a1 (radians, 0 = 12 o'clock, clockwise). */
export function arcPath(cx, cy, r, ir, a0, a1) {
  if (a1 - a0 >= Math.PI * 2 - 1e-6) a1 = a0 + Math.PI * 2 - 1e-4;
  const p = (rad, a) => [cx + rad * Math.sin(a), cy - rad * Math.cos(a)];
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = p(r, a0); const [x1, y1] = p(r, a1); const [x2, y2] = p(ir, a1); const [x3, y3] = p(ir, a0);
  return `M${r2(x0)} ${r2(y0)}A${r} ${r} 0 ${large} 1 ${r2(x1)} ${r2(y1)}L${r2(x2)} ${r2(y2)}A${ir} ${ir} 0 ${large} 0 ${r2(x3)} ${r2(y3)}Z`;
}

/** Slices for a donut, largest first (stable for ties), clockwise from 12 o'clock: at most `max` (default 6) entries,
 * the smallest folded into "Other". Negative values count as 0. */
export function donutSlices(data, { max = 6, otherLabel = 'Other' } = {}) {
  const rows = data.map((d, i) => [{ label: d.label, value: Math.max(0, Number(d.value) || 0) }, i]).sort((a, b) => b[0].value - a[0].value || a[1] - b[1]).map((x) => x[0]);
  let list = rows;
  if (rows.length > max) { const keep = rows.slice(0, max - 1); const rest = rows.slice(max - 1).reduce((s, d) => s + d.value, 0); list = [...keep, { label: otherLabel, value: rest, other: true }]; }
  const total = list.reduce((s, d) => s + d.value, 0);
  let a = 0;
  return { total, slices: list.map((d) => { const share = total ? d.value / total : 0; const s = { ...d, share, a0: a, a1: a + share * Math.PI * 2 }; a = s.a1; return s; }) };
}

/** Move label y positions apart so none are closer than `gap`, keeping order. */
export function spreadLabels(ys, gap, min = -Infinity, max = Infinity) {
  const idx = ys.map((y, i) => [y, i]).sort((a, b) => a[0] - b[0]);
  const out = idx.map(([y]) => y);
  for (let i = 1; i < out.length; i++) if (out[i] - out[i - 1] < gap) out[i] = out[i - 1] + gap;
  if (out.length && out[out.length - 1] > max) { out[out.length - 1] = max; for (let i = out.length - 2; i >= 0; i--) if (out[i + 1] - out[i] < gap) out[i] = out[i + 1] - gap; }
  if (out.length && out[0] < min) { out[0] = min; for (let i = 1; i < out.length; i++) if (out[i] - out[i - 1] < gap) out[i] = out[i - 1] + gap; }
  const res = new Array(ys.length); idx.forEach(([, i], k) => { res[i] = out[k]; }); return res;
}

/** Show every n-th category label so labels of ~charW px each don't overlap in `width`. */
export function labelStride(labels, width, charW = 7, pad = 12) {
  const longest = Math.max(1, ...labels.map((l) => String(l).length));
  const fit = Math.max(1, Math.floor(width / (longest * charW + pad)));
  return Math.max(1, Math.ceil(labels.length / fit));
}

/** One-sentence summary for screen readers: "Income: 1.2 L to 1.8 L (high 1.9 L in Oct)." */
export function summarize(rows, xKey, series, format = String) {
  return series.map((s) => {
    const vals = rows.map((r) => Number(r[s.key])).filter(Number.isFinite);
    if (!vals.length) return `${s.label}: no data.`;
    let hi = -Infinity; let hiIdx = -1;
    rows.forEach((r, i) => { const v = Number(r[s.key]); if (Number.isFinite(v) && v > hi) { hi = v; hiIdx = i; } });
    return `${s.label}: ${format(vals[0])} to ${format(vals[vals.length - 1])}, high ${format(hi)}${xKey ? ' in ' + rows[hiIdx][xKey] : ''}.`;
  }).join(' ');
}

/** Pick per-series styles. Up to 3 series: grey ramp (mono) with an optional highlighted series. More: categorical. */
export function pickStyles(series, { palette = 'auto', highlight } = {}, { monoStyle, seriesStyle, highlightColor }) {
  const mono = palette === 'mono' || (palette === 'auto' && series.length <= 3);
  let g = 0;
  return series.map((s, i) => {
    if (mono) {
      if (highlight != null && s.key === highlight) return { ...monoStyle(0), color: highlightColor, dash: undefined, highlighted: true };
      const st = monoStyle(Math.min(2, g)); g++; return st;
    }
    const st = seriesStyle(i); return highlight != null && s.key === highlight ? { ...st, color: highlightColor, highlighted: true } : st;
  });
}
