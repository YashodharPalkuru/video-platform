// Copied from design-studio packages/react/src/charts.js @ 577e355 by scripts/vendor-monodot-charts.mjs. Do not edit here.
// Monodot chart components: LineChart, AreaChart, BarChart, DonutChart, Sparkline. SVG, no dependencies.
// Colours come from chart tokens (via ./chart.js), so they follow the theme. Colour is never the only channel:
// series also differ by dash and marker shape (lines) or fill pattern (bars), and are labelled directly or in a legend.
// Every chart (except Sparkline) can switch to a data table. Rules: docs/charts.md.
import * as React from 'react';
import { Table, useStrings } from './shim.js';
import { fwd } from './react-util.js';
import { seriesStyle, monoStyle, sequential, highlight as HIGHLIGHT, other as OTHER, chrome } from './chart.js';
import { niceTicks, linear, extent, linePath, areaPath, arcPath, donutSlices, spreadLabels, labelStride, summarize, pickStyles } from './chart-geom.js';
import { formatNumberIN, formatCompactINR } from './india.js';

const h = React.createElement;
const cx = (...a) => a.filter(Boolean).join(' ');
const CHAR = 7.5; // first-paint estimate of one caption character (Space Mono 11px); replaced by the measured width after mount
const defaultFormat = (v) => formatNumberIN(v, { decimals: 1 });
// Axis ticks use one unit per axis, chosen from the largest tick: "₹0.5 L, ₹1 L", not "₹50,000, ₹1 L".
const axisFormat = (format, ticks) => {
  if (format !== formatCompactINR) return format;
  const top = Math.max(...ticks.map(Math.abs)); const [d, u] = top >= 1e7 ? [1e7, 'Cr'] : top >= 1e5 ? [1e5, 'L'] : [];
  return d ? (v) => (v < 0 ? '-₹' : '₹') + formatNumberIN(Math.abs(v) / d, { decimals: 2 }) + (v ? ' ' + u : '') : format;
};
const useIso = typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

// Width of the container, the root font scale (1 at 16px) and the measured width of one label character (monospace),
// so margins follow text-only zoom and the real font instead of a fixed px-per-character guess.
function useWidth(initial) {
  const ref = React.useRef(null); const [w, setW] = React.useState(initial); const [fs, setFs] = React.useState(1); const [cw, setCw] = React.useState(0);
  useIso(() => {
    const el = ref.current; if (!el) return;
    const read = () => {
      const v = Math.round(el.getBoundingClientRect().width); if (v > 0) setW(v); setFs(parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1);
      let c = 0; el.querySelectorAll('text').forEach((t) => { const n = t.textContent.length; if (n && t.getBBox) c = Math.max(c, t.getBBox().width / n); }); if (c) setCw(Math.ceil(c * 10) / 10);
    };
    read(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => ref.current && read());
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read); ro.observe(el); return () => ro.disconnect();
  }, []);
  return [ref, w, fs, cw || CHAR * fs];
}

/* Marker shapes (second channel after colour). */
function Marker({ shape, x, y, r = 3.5, color }) {
  const p = { fill: color, stroke: color, strokeWidth: 1.5 };
  switch (shape) {
    case 'square': return h('rect', { x: x - r, y: y - r, width: 2 * r, height: 2 * r, ...p });
    case 'triangle': return h('path', { d: `M${x} ${y - r * 1.15}L${x + r * 1.1} ${y + r * 0.85}L${x - r * 1.1} ${y + r * 0.85}Z`, ...p });
    case 'diamond': return h('path', { d: `M${x} ${y - r * 1.3}L${x + r * 1.3} ${y}L${x} ${y + r * 1.3}L${x - r * 1.3} ${y}Z`, ...p });
    case 'cross': return h('path', { d: `M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}`, fill: 'none', stroke: color, strokeWidth: 2 });
    case 'plus': return h('path', { d: `M${x - r} ${y}L${x + r} ${y}M${x} ${y - r}L${x} ${y + r}`, fill: 'none', stroke: color, strokeWidth: 2 });
    default: return h('circle', { cx: x, cy: y, r, ...p });
  }
}
/* Bar fill patterns: series 2+ get a texture so bars don't depend on colour alone. */
const PATTERNS = [null, 'M0 6L6 0', 'M1.5 1.5h.01M4.5 4.5h.01', 'M0 0L6 6', 'M0 3H6', 'M0 0L6 6M0 6L6 0'];
function patternDefs(uid, styles) {
  return h('defs', null, styles.map((st, i) => PATTERNS[i % PATTERNS.length] ? h('pattern', { key: i, id: `${uid}-p${i}`, width: 6, height: 6, patternUnits: 'userSpaceOnUse' },
    h('rect', { width: 6, height: 6, fill: st.color }), h('path', { d: PATTERNS[i % PATTERNS.length], stroke: 'var(--bg)', strokeWidth: 1.5, strokeLinecap: 'round' })) : null));
}
const barFill = (uid, st, i) => (PATTERNS[i % PATTERNS.length] ? `url(#${uid}-p${i})` : st.color);

/* Figure: caption, optional description, chart/table switch, legend. */
function ChartFrame({ title, description, kind, tableColumns, tableRows, tableKey, showToggle = true, legend, className, children, dom }) {
  const [table, setTable] = React.useState(false); const S = useStrings();
  return h('figure', { ...dom, className: cx('md-chart', className) },
    h('div', { className: 'md-chart-head' },
      h('figcaption', { className: 'md-chart-title' }, title, description ? h('span', { className: 'md-chart-desc' }, description) : null),
      // Toggle button: the name stays "Table view of …" and aria-pressed carries the state (APG: a toggle's label must not change).
      showToggle && tableColumns ? h('button', { type: 'button', className: 'md-btn md-btn-ghost md-btn-sm md-chart-toggle', 'aria-pressed': table, onClick: () => setTable((t) => !t) },
        S.tableView, h('span', { className: 'md-visually-hidden' }, S.viewOf(kind))) : null),
    table ? h(Table, { caption: typeof title === 'string' ? title : kind, columns: tableColumns, rows: tableRows, rowKey: tableKey, className: 'md-chart-table' }) : children,
    !table && legend ? legend : null);
}
function Legend({ items }) {
  return h('ul', { className: 'md-chart-legend' }, items.map((it, i) => h('li', { key: i }, h('svg', { width: 24, height: 12, 'aria-hidden': true, className: 'md-chart-swatch' }, it.swatch), h('span', null, it.label))));
}
const lineSwatch = (st) => [h('line', { key: 'l', x1: 0, x2: 24, y1: 6, y2: 6, stroke: st.color, strokeWidth: 2, strokeDasharray: st.dash }), h(Marker, { key: 'm', shape: st.marker, x: 12, y: 6, r: 3, color: st.color })];

function tableFor(data, x, series, format, xLabel) {
  return [[{ key: x, label: xLabel || x }, ...series.map((s) => ({ key: s.key, label: s.label, numeric: true, render: (r) => format(Number(r[s.key])) }))], data];
}

/* ---------- LineChart / AreaChart ---------- */
export const LineChart = fwd(function LineChart({ title, description, data, x, xLabel, series, height = 240, format = defaultFormat, xFormat = String, area = false, zero, palette = 'auto', highlight, markers = 'auto', table = true, className, ...dom }) {
  const [ref, W, fs, C] = useWidth(600); const n = data.length; const S = useStrings(); const kind = area ? S.areaChart : S.lineChart;
  const styles = pickStyles(series, { palette, highlight }, { monoStyle, seriesStyle, highlightColor: HIGHLIGHT });
  const [lo, hi] = extent(data, series.map((s) => s.key), { zero: zero ?? area });
  const ticks = niceTicks(lo, hi, height < 180 ? 3 : 4); const y0 = ticks[0]; const y1 = ticks[ticks.length - 1]; const tf = axisFormat(format, ticks);
  const direct = series.length > 1 && series.length <= 4;
  const left = Math.max(...ticks.map((t) => tf(t).length)) * C + 10;
  const right = direct ? Math.max(...series.map((s) => s.label.length)) * C + 18 : 12;
  const top = 10; const bottom = 12 + 14 * fs; const pw = Math.max(40, W - left - right); const ph = height - top - bottom;
  const X = (i) => left + (n <= 1 ? pw / 2 : (i * pw) / (n - 1)); const Y = linear(y0, y1, top + ph, top);
  const stride = labelStride(data.map((d) => xFormat(d[x])), pw, C);
  const showAll = markers === true || (markers === 'auto' && n <= 12);
  const pts = series.map((s) => data.map((d, i) => [X(i), Number.isFinite(Number(d[s.key])) && d[s.key] !== null && d[s.key] !== '' ? Y(Number(d[s.key])) : null]));
  const lastY = pts.map((p) => { for (let i = p.length - 1; i >= 0; i--) if (p[i][1] != null) return p[i][1]; return top; });
  const labelY = direct ? spreadLabels(lastY, 14 * fs, top + 4, top + ph) : [];
  const [cols, rows] = tableFor(data, x, series, format, xLabel);
  const order = styles.map((st, i) => i).sort((a, b) => (styles[a].highlighted ? 1 : 0) - (styles[b].highlighted ? 1 : 0)); // highlighted drawn last
  const svg = h('svg', { width: W, height, viewBox: `0 0 ${W} ${height}`, role: 'img', 'aria-label': `${S.chartKind(kind)} ${summarize(data, x, series, format)}`, className: 'md-chart-svg' },
    ticks.map((t) => h('g', { key: 't' + t },
      h('line', { x1: left, x2: left + pw, y1: Y(t), y2: Y(t), stroke: t === 0 ? chrome.axis : chrome.grid, strokeWidth: 1 }),
      h('text', { x: left - 8, y: Y(t), dy: '0.32em', textAnchor: 'end' }, tf(t)))),
    data.map((d, i) => i % stride === 0 ? h('text', { key: 'x' + i, x: X(i), y: height - 8, textAnchor: n <= 1 ? 'middle' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle' }, xFormat(d[x])) : null),
    order.map((si) => { const st = styles[si]; const p = pts[si]; return h('g', { key: series[si].key },
      area ? h('path', { d: areaPath(p, Y(Math.max(y0, Math.min(0, y1)))), fill: st.color, fillOpacity: st.highlighted ? 0.2 : 0.12, stroke: 'none' }) : null,
      h('path', { d: linePath(p), fill: 'none', stroke: st.color, strokeWidth: st.highlighted ? 2.5 : 2, strokeDasharray: st.dash, strokeLinejoin: 'round', strokeLinecap: 'round' }),
      p.map(([px, py], i) => py != null && (showAll || i === p.length - 1) ? h(Marker, { key: i, shape: st.marker, x: px, y: py, r: 3, color: st.color }) : null)); }),
    direct ? series.map((s, i) => h('text', { key: 'l' + s.key, x: left + pw + 8, y: labelY[i], dy: '0.32em', className: cx('md-chart-direct', styles[i].highlighted && 'is-highlight') }, s.label)) : null);
  const legend = !direct && series.length > 1 ? h(Legend, { items: series.map((s, i) => ({ label: s.label, swatch: lineSwatch(styles[i]) })) }) : null;
  return h(ChartFrame, { dom, title, description, kind, tableColumns: table ? cols : null, tableRows: rows, tableKey: x, legend, className },
    h('div', { ref, className: 'md-chart-plot' }, svg));
});
export const AreaChart = fwd(function AreaChart(p) { return h(LineChart, { ...p, area: true }); });

/* ---------- BarChart ---------- */
export const BarChart = fwd(function BarChart({ title, description, data, x, xLabel, series, height, orientation = 'vertical', format = defaultFormat, xFormat = String, highlight, highlightSeries, palette = 'auto', valueLabels = 'auto', table = true, className, ...dom }) {
  const [ref, W, fs, C] = useWidth(600); const uid = React.useId().replace(/:/g, ''); const S = useStrings();
  const n = data.length; const m = series.length; const horiz = orientation === 'horizontal';
  const styles = pickStyles(series, { palette, highlight: highlightSeries }, { monoStyle, seriesStyle, highlightColor: HIGHLIGHT });
  const [lo, hi] = extent(data, series.map((s) => s.key)); const ticks = niceTicks(lo, hi, 4);
  const t0 = ticks[0]; const t1 = ticks[ticks.length - 1]; const tf = axisFormat(format, ticks);
  let showVals = valueLabels === true || (valueLabels === 'auto' && n * m <= 12);
  const cats = data.map((d) => xFormat(d[x]));
  const fillFor = (d, si) => (m === 1 && highlight != null && d[x] === highlight ? HIGHLIGHT : m === 1 ? styles[0].color : barFill(uid, styles[si], si));
  let body; let Hh;
  if (!horiz) {
    Hh = height ?? 240;
    const left = Math.max(...ticks.map((t) => tf(t).length)) * C + 10; const bottom = 12 + 14 * fs;
    const pw = Math.max(40, W - left - 8); const band = pw / Math.max(1, n);
    // 'auto' drops value labels when the widest one cannot fit its bar slot (narrow screens); the table keeps the numbers.
    if (valueLabels === 'auto' && showVals) { const widest = Math.max(...data.flatMap((d) => series.map((s) => format(Number(d[s.key]) || 0).length))) * C; if (widest > band / m - 2) showVals = false; }
    const top = showVals ? 8 + 12 * fs : 10; const ph = Hh - top - bottom;
    const bw = Math.min(48, (band * 0.72) / m); const Y = linear(t0, t1, top + ph, top); const stride = labelStride(cats, pw, C);
    body = [
      ticks.map((t) => h('g', { key: 't' + t }, h('line', { x1: left, x2: left + pw, y1: Y(t), y2: Y(t), stroke: t === 0 ? chrome.axis : chrome.grid }), h('text', { x: left - 8, y: Y(t), dy: '0.32em', textAnchor: 'end' }, tf(t)))),
      data.map((d, i) => { const gx = left + i * band + (band - bw * m) / 2; return h('g', { key: 'b' + i },
        series.map((s, si) => { const v = Number(d[s.key]) || 0; const ya = Y(Math.max(0, v)); const yb = Y(Math.min(0, v)); const bx = gx + si * bw;
          return h('g', { key: s.key }, h('rect', { x: bx + 1, y: ya, width: Math.max(1, bw - 2), height: Math.max(1, yb - ya), rx: 2, fill: fillFor(d, si) }),
            showVals ? h('text', { x: bx + bw / 2, y: v >= 0 ? ya - 6 : yb + 12, textAnchor: 'middle', className: cx('md-chart-value', m === 1 && d[x] === highlight && 'is-highlight') }, format(v)) : null); }),
        i % stride === 0 ? h('text', { x: left + i * band + band / 2, y: Hh - 8, textAnchor: 'middle' }, cats[i]) : null); }),
    ];
  } else {
    const rowH = Math.max(28 * fs, m * 16 + 12); const bottom = 10 + 14 * fs; Hh = height ?? n * rowH + 4 + bottom;
    const left = Math.min(W * 0.4, Math.max(...cats.map((c) => c.length)) * C + 12); const right = showVals ? Math.max(...data.flatMap((d) => series.map((s) => format(Number(d[s.key]) || 0).length))) * C + 12 : 12;
    const top = 4; const pw = Math.max(40, W - left - right); const ph = Hh - top - bottom; const band = ph / Math.max(1, n);
    const bh = Math.min(28, (band * 0.72) / m); const X = linear(t0, t1, left, left + pw); const tickStride = labelStride(ticks.map(tf), pw, C);
    body = [
      ticks.map((t, ti) => h('g', { key: 't' + t }, h('line', { y1: top, y2: top + ph, x1: X(t), x2: X(t), stroke: t === 0 ? chrome.axis : chrome.grid }), ti % tickStride === 0 ? h('text', { y: Hh - 6, x: X(t), textAnchor: 'middle' }, tf(t)) : null)),
      data.map((d, i) => { const gy = top + i * band + (band - bh * m) / 2; return h('g', { key: 'b' + i },
        h('text', { x: left - 8, y: top + i * band + band / 2, dy: '0.32em', textAnchor: 'end', className: 'md-chart-cat' }, cats[i]),
        series.map((s, si) => { const v = Number(d[s.key]) || 0; const xa = X(Math.min(0, v)); const xb = X(Math.max(0, v)); const by = gy + si * bh;
          return h('g', { key: s.key }, h('rect', { y: by + 1, x: xa, height: Math.max(1, bh - 2), width: Math.max(1, xb - xa), rx: 2, fill: fillFor(d, si) }),
            showVals ? h('text', { y: by + bh / 2, dy: '0.32em', x: v >= 0 ? xb + 6 : xa - 6, textAnchor: v >= 0 ? 'start' : 'end', className: cx('md-chart-value', m === 1 && d[x] === highlight && 'is-highlight') }, format(v)) : null); })); }),
    ];
  }
  const label = `${S.chartKind(S.barChart)} ${summarize(data, x, series, format)}${highlight != null ? S.highlighted(xFormat(highlight)) : ''}`;
  const svg = h('svg', { width: W, height: Hh, viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': label, className: 'md-chart-svg' }, m > 1 ? patternDefs(uid, styles) : null, body);
  const legend = m > 1 ? h(Legend, { items: series.map((s, i) => ({ label: s.label, swatch: h('rect', { width: 24, height: 12, rx: 2, fill: barFill(uid, styles[i], i) }) })) }) : null;
  const [cols, rows] = tableFor(data, x, series, format, xLabel);
  return h(ChartFrame, { dom, title, description, kind: S.barChart, tableColumns: table ? cols : null, tableRows: rows, tableKey: x, legend, className },
    h('div', { ref, className: 'md-chart-plot' }, svg));
});

/* ---------- DonutChart ---------- */
// Default: one grey ramp, largest slice strongest (part-to-whole needs no hue identity); `highlight` is the only red.
// palette="categorical" only when slice identity must match another chart on the page.
export const DonutChart = fwd(function DonutChart({ title, description, data, format = defaultFormat, highlight, palette = 'mono', centerLabel, centerValue, size = 200, max = 6, otherLabel, table = true, className, ...dom }) {
  const S = useStrings(); centerLabel = centerLabel ?? S.total; otherLabel = otherLabel ?? S.other;
  const uid = React.useId().replace(/:/g, '');
  const { total, slices } = donutSlices(data, { max, otherLabel });
  const hl = (s) => highlight != null && s.label === highlight; const cat = palette === 'categorical' && highlight == null;
  // Grey step by sorted position among the named slices, the same with or without `highlight` (it only takes over its slot's colour).
  const n = slices.filter((s) => !s.other).length; const lo = n >= 6 ? 2 : 3;
  const step = (i) => Math.round(n <= 1 ? 7 : 7 - (i * (7 - lo)) / (n - 1));
  const colors = slices.map((s, i) => s.other ? `url(#${uid}-other)` : hl(s) ? HIGHLIGHT : cat ? seriesStyle(Math.min(5, i)).color : sequential(step(i)));
  // Steps 1-3 are under 3:1 on the page (the light end in light mode, the dark end in dark): a 1px line-strong outline keeps those
  // slices and their legend swatches visible (WCAG 1.4.11). Steps 4-7 pass on their own.
  const pale = (s, i) => !s.other && !hl(s) && !cat && step(i) <= 3;
  const r = size / 2; const ir = r * 0.62; const sep = slices.filter((s) => s.value > 0).length > 1;
  const pct = (s) => (Math.round(s.share * 1000) / 10).toString().replace(/\.0$/, '') + '%';
  // Centre text is sized from the hole, so larger text settings cannot push it into the ring.
  const svg = h('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}`, role: 'img', className: 'md-chart-svg md-donut-svg',
    'aria-label': `${S.chartKind(S.donutChart)} ${centerLabel} ${format(total)}. ` + slices.map((s) => `${s.label} ${pct(s)}`).join(', ') + '.' },
    h('defs', null, h('pattern', { id: `${uid}-other`, width: 6, height: 6, patternUnits: 'userSpaceOnUse' }, h('rect', { width: 6, height: 6, fill: OTHER }), h('path', { d: PATTERNS[1], stroke: 'var(--surface)', strokeWidth: 1.5, strokeLinecap: 'round' }))),
    slices.map((s, i) => s.value > 0 ? h('path', { key: i, d: arcPath(r, r, r, ir, s.a0, Math.max(s.a0 + 0.001, s.a1)), fill: colors[i], stroke: sep ? 'var(--surface)' : undefined, strokeWidth: sep ? 2 : undefined, strokeLinejoin: 'round' }) : null),
    // Outline inside the slice (inset past the 2px separators), so it never bridges the gaps between slices.
    slices.map((s, i) => { if (!(s.value > 0) || !pale(s, i)) return null; const d = sep ? 2 / ((r + ir) / 2) : 0; const a0 = s.a0 + d, a1 = Math.max(a0 + 0.001, s.a1 - d);
      return h('path', { key: 'o' + i, className: 'md-donut-outline', d: arcPath(r, r, r - 1, ir + 1, a0, a1), fill: 'none', stroke: 'var(--line-strong)', strokeWidth: 1, strokeLinejoin: 'round' }); }),
    h('text', { x: r, y: r - ir * 0.13, textAnchor: 'middle', className: 'md-donut-label', style: { fontSize: `min(var(--type-caption-font-size), ${Math.round(ir * 0.18)}px)` } }, centerLabel),
    h('text', { x: r, y: r + ir * 0.23, textAnchor: 'middle', className: 'md-donut-value', style: { fontSize: `min(var(--type-heading-font-size), ${Math.round(ir * 0.33)}px)` } }, centerValue ?? format(total)));
  const legend = h('ul', { className: 'md-donut-legend' }, slices.map((s, i) => h('li', { key: i, className: hl(s) ? 'is-highlight' : undefined },
    h('svg', { width: 12, height: 12, 'aria-hidden': true, className: 'md-chart-swatch' }, pale(s, i) ? h('rect', { x: 0.5, y: 0.5, width: 11, height: 11, rx: 2.5, fill: colors[i], stroke: 'var(--line-strong)', strokeWidth: 1 }) : h('rect', { width: 12, height: 12, rx: 3, fill: colors[i] })),
    h('span', { className: 'md-donut-name' }, s.label), h('span', { className: 'md-donut-num' }, format(s.value)), h('span', { className: 'md-donut-pct' }, pct(s)))));
  const cols = [{ key: 'label', label: S.item }, { key: 'value', label: S.value, numeric: true, render: (r) => format(r.value) }, { key: 'share', label: S.share, numeric: true, render: pct }];
  return h(ChartFrame, { dom, title, description, kind: S.donutChart, tableColumns: table ? cols : null, tableRows: slices, tableKey: 'label', className },
    h('div', { className: 'md-donut' }, svg, legend));
});

/* ---------- Sparkline ---------- */
// Word-sized trend. label is required (it is the accessible name). width: number or 'fill'.
export const Sparkline = fwd(function Sparkline({ data, label, width = 120, height = 32, area = false, format = defaultFormat, highlightLast = false, className, ref: outer, ...rest }) {
  const [ref, W0] = useWidth(typeof width === 'number' ? width : 120);  const W = typeof width === 'number' ? width : W0;
  const vals = data.map(Number); const ok = vals.filter(Number.isFinite);
  const lo = Math.min(...ok); const hi = Math.max(...ok); const pad = 3;
  const X = linear(0, Math.max(1, vals.length - 1), pad, W - pad); const Y = linear(lo, hi === lo ? lo + 1 : hi, height - pad, pad);
  const pts = vals.map((v, i) => [X(i), Number.isFinite(v) ? Y(v) : null]);
  const last = pts[pts.length - 1];
  const name = ok.length ? `${label}: ${format(ok[0])} to ${format(ok[ok.length - 1])}, low ${format(lo)}, high ${format(hi)}` : `${label}: no data`;
  const svg = h('svg', { ...rest, ref: outer, width: W, height, viewBox: `0 0 ${W} ${height}`, role: 'img', 'aria-label': name, className: cx('md-spark', className) },
    area ? h('path', { d: areaPath(pts, height - pad), fill: 'var(--chart-mono-1)', fillOpacity: 0.12 }) : null,
    h('path', { d: linePath(pts), fill: 'none', stroke: 'var(--chart-mono-1)', strokeWidth: 1.5, strokeLinejoin: 'round', strokeLinecap: 'round' }),
    last && last[1] != null ? h('circle', { cx: last[0], cy: last[1], r: 2.5, fill: highlightLast ? HIGHLIGHT : 'var(--chart-mono-1)' }) : null);
  return typeof width === 'number' ? svg : h('span', { ref, className: 'md-spark-fill' }, svg);
});

export { seriesStyle, monoStyle, sequential, diverging, highlight, other, chrome } from './chart.js';
