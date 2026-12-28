/**
 * Item forms a library scene reads from `props.items` beyond plain text (design-studio video-core/styles), so the shot
 * check can say when a shot leaves out one the scene draws from, or writes it wrong. Keys are library ids
 * `<style>/<scene>`. A new kit scene that parses a tagged item gets an entry here in the same change.
 */
export type ItemForm = {form: string; what: string; ok: (item: string, props: Record<string, unknown>) => string | undefined};

const YEAR = /\b(1[5-9]\d\d|20\d\d)\b/;
const count = (p: Record<string, unknown>) => (Array.isArray(p.values) ? p.values.length : 0);
const nums = (p: Record<string, unknown>) => (Array.isArray(p.values) ? p.values.map(Number) : []);

export const SCENE_ITEMS: Record<string, {forms: ItemForm[]; problems?: (items: string[], props: Record<string, unknown>) => string[]; /** run problems with no items too: the scene's items are optional */ always?: boolean}> = {
  'chart-story/line-reveal': {
    forms: [
      {form: '<point>|<note>', what: 'a note pinned to point <point> (0 = first value) as the line reaches it',
        ok: (it, p) => { const k = Number(it.split('|')[0]); return Number.isInteger(k) && k >= 0 && (!count(p) || k < count(p)) ? undefined : `note "${it}" names point ${it.split('|')[0]}, but values has points 0 to ${Math.max(0, count(p) - 1)}`; }},
      {form: 'axis|<first year>|<last year>', what: 'years along the axis: the years of the first and last value',
        ok: (it) => { const [, a, b] = it.split('|').map(Number); return Number.isInteger(a) && Number.isInteger(b) && a < b ? undefined : `"${it}" needs two whole years, first before last (axis|2003|2014)`; }},
    ],
    // A line over years shows no years unless the shot names them: its words carry a year but no axis item.
    problems: (items, p) => !items.some((i) => i.startsWith('axis|')) && YEAR.test([p.title, p.sub, p.label, ...items].join(' '))
      ? ['the line runs over years but draws none: add items "axis|<first year>|<last year>", the years of the first and last value'] : [],
  },
  // Plain-text rows, but the scene draws only so many: past that a row is dropped without a word.
  'swiss-grid/knife-delete': {
    forms: [],
    problems: (items, p) => {
      const n = Math.min(items.length, 6), cut = Array.isArray(p.values) ? Number(p.values[0]) : 1, out: string[] = [];
      if (items.length > 6) out.push(`the list shows 6 rows, so ${items.length - 6} of ${items.length} are dropped: cut it to 6`);
      if (!Number.isInteger(cut) || cut < 0 || cut >= n) out.push(`values[0] is the row to cut (0 = first), but ${p.values && (p.values as unknown[])[0]} is not a row 0 to ${n - 1}`);
      return out;
    },
  },
  // Chart Story's count scenes pair items with values; a pair out of step is drawn trimmed or off the scale without a word.
  'chart-story/one-mark': {
    forms: [],
    problems: (items, p) => {
      const v = nums(p), out: string[] = [];
      if (items.length !== 2) out.push(`items are the two axis ends (the first mark's label, then the far end), but the shot has ${items.length}`);
      if (v.length > 1 && v[1] < v[0]) out.push(`values[1] is the axis top, but ${v[1]} is below the mark ${v[0]}: the mark would run off the chart`);
      return out;
    },
  },
  'chart-story/empty-cell': {
    forms: [],
    problems: (items, p) => {
      const v = nums(p);
      return v.length && items.length !== v.length + 1 ? [`items label every bar and then the empty slot, so they need one more than values (${v.length + 1}), but the shot has ${items.length}`] : [];
    },
  },
  'chart-story/break-frame': {
    forms: [],
    problems: (items, p) => {
      const v = nums(p), out: string[] = [];
      if (v.length && items.length !== v.length) out.push(`each value needs its label: ${v.length} values but ${items.length} items, so the chart is cut to the shorter`);
      if (v.length >= 3 && v[v.length - 1] <= Math.max(...v.slice(0, -1))) out.push(`the last value is the spike that breaks the frame, but ${v[v.length - 1]} is not above the rest`);
      return out;
    },
  },
  'chart-story/morph': {
    forms: [],
    problems: (items, p) => {
      const v = nums(p), out: string[] = [];
      if (v.length && items.length !== v.length) out.push(`each group needs its name: ${v.length} values but ${items.length} items`);
      if (Math.min(items.length, v.length || items.length) > 4) out.push('the morph shows 4 groups at most: the rest are dropped');
      const big = v.filter((x) => x > 40 || x < 1);
      if (big.length) out.push(`each group is 1 to 40 squares, so ${big.join(', ')} would be clamped: scale the counts (one square = several people)`);
      return out;
    },
  },
  'dark-report/radial-ping': {
    forms: [],
    problems: (items, p) => {
      const v = nums(p), out: string[] = [];
      if (items.length > 3) out.push(`items are the range rings, 3 at most, so ${items.length - 3} of ${items.length} are dropped`);
      if (v.length && (v[0] < 1 || v[0] > 3)) out.push(`values[0] is the number of pings, 1 to 3, so ${v[0]} would be clamped`);
      return out;
    },
  },
  'dark-report/rewrite-time': {
    forms: [],
    problems: (items) => items.length !== 2 ? [`items are the two dates, old then new, but the shot has ${items.length}`] : [],
  },
  'heat-vision/travelling-split': {
    forms: [],
    problems: (items, p) => {
      const out: string[] = [];
      if (items.length > 1) out.push(`items[0] is the one hidden part, so ${items.length - 1} more are dropped`);
      if (count(p) > 1) out.push(`values[0] is that part's temperature, so ${count(p) - 1} more values are dropped`);
      return out;
    },
  },
  'heat-vision/isotherm-alarm': {
    forms: [],
    always: true,
    problems: (items, p) => {
      const v = nums(p), temps = v.slice(1), out: string[] = [];
      if (!v.length) return out;
      if (!temps.length) out.push('values are [threshold, temperatures...], but there are no temperatures after the threshold');
      if (temps.length > 12) out.push(`the panel shows 12 breakers, so ${temps.length - 12} of ${temps.length} temperatures are dropped`);
      const shown = Math.min(12, temps.length);
      if (items.length > shown) out.push(`items are breaker labels, one per temperature, so ${items.length - shown} of ${items.length} are unused`);
      if (temps.length && !temps.some((t) => t > v[0])) out.push(`no temperature is over the threshold ${v[0]}, so nothing raises the alarm`);
      return out;
    },
  },
  'orbit-view/time-rings': {
    forms: [],
    problems: (items, p) => {
      const v = nums(p), out: string[] = [];
      if (items.length < 2) out.push(`items are the years, 2 to 5, but the shot has ${items.length}`);
      if (items.length > 5) out.push(`items are the years, 5 at most, so ${items.length - 5} of ${items.length} are dropped`);
      if (v.length !== items.length) out.push(`values are the area for each year, one per item, but there are ${v.length} for ${items.length} years`);
      if (v.length && !(v[0] > 0)) out.push('values[0] is the first year\'s area and every ring is sized against it, so it must be above 0');
      return out;
    },
  },
  'orbit-view/colour-returns': {
    forms: [],
    always: true,
    problems: (items, p) => {
      const v = nums(p), out: string[] = [];
      if (items.length > 1) out.push(`items[0] is the one reading, so ${items.length - 1} more are dropped`);
      if (v.length && v.length !== 4) out.push(`values are [cx, cy, rx, ry] as fractions of the frame, 4 numbers, but there are ${v.length}`);
      if (v.some((x) => !(x >= 0 && x <= 1))) out.push('values are fractions of the frame, each 0 to 1');
      return out;
    },
  },
  'swiss-grid/programme': {
    forms: [],
    problems: (items) => items.length > 3 ? [`the programme shows 3 rules, so ${items.length - 3} of ${items.length} are dropped: keep the 3 that matter`] : [],
  },
};

/** Problems with a shot's items for a scene that reads tagged items: a form written wrong, a form it should carry. */
export const itemProblems = (scene: string, props: Record<string, unknown> | undefined): string[] => {
  const s = SCENE_ITEMS[scene], p = props ?? {};
  if (!s) return [];
  const has = Array.isArray(p.items) && p.items.length > 0;
  if (!has && !s.always) return [];
  const items = has ? (p.items as unknown[]).map(String) : [], out: string[] = [];
  for (const it of items) {
    const tag = it.split('|')[0], f = s.forms.find((x) => x.form.startsWith(`${tag}|`)) ?? s.forms.find((x) => x.form.startsWith('<'));
    const bad = it.includes('|') ? f?.ok(it, p) : undefined;
    if (bad) out.push(`${scene}: ${bad}`);
  }
  return [...out, ...(s.problems?.(items, p) ?? []).map((x) => `${scene}: ${x}`)];
};
