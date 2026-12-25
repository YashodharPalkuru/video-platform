/**
 * Item forms a library scene reads from `props.items` beyond plain text (design-studio video-core/styles), so the shot
 * check can say when a shot leaves out one the scene draws from, or writes it wrong. Keys are library ids
 * `<style>/<scene>`. A new kit scene that parses a tagged item gets an entry here in the same change.
 */
export type ItemForm = {form: string; what: string; ok: (item: string, props: Record<string, unknown>) => string | undefined};

const YEAR = /\b(1[5-9]\d\d|20\d\d)\b/;
const count = (p: Record<string, unknown>) => (Array.isArray(p.values) ? p.values.length : 0);

export const SCENE_ITEMS: Record<string, {forms: ItemForm[]; problems?: (items: string[], props: Record<string, unknown>) => string[]}> = {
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
  'swiss-grid/programme': {
    forms: [],
    problems: (items) => items.length > 3 ? [`the programme shows 3 rules, so ${items.length - 3} of ${items.length} are dropped: keep the 3 that matter`] : [],
  },
};

/** Problems with a shot's items for a scene that reads tagged items: a form written wrong, a form it should carry. */
export const itemProblems = (scene: string, props: Record<string, unknown> | undefined): string[] => {
  const s = SCENE_ITEMS[scene], p = props ?? {};
  if (!s || !Array.isArray(p.items) || !p.items.length) return [];
  const items = p.items.map(String), out: string[] = [];
  for (const it of items) {
    const tag = it.split('|')[0], f = s.forms.find((x) => x.form.startsWith(`${tag}|`)) ?? s.forms.find((x) => x.form.startsWith('<'));
    const bad = it.includes('|') ? f?.ok(it, p) : undefined;
    if (bad) out.push(`${scene}: ${bad}`);
  }
  return [...out, ...(s.problems?.(items, p) ?? []).map((x) => `${scene}: ${x}`)];
};
