// Find the numbers a viewer hears or reads. Digits in any language (with en/hi/te magnitude words); spelled-out numbers in English only. Pure; used by check.ts.
import {stripMarkers, type Scene} from '../schema/storyboard';

/** Text as heard/read for checking: markers removed, quantity tokens ({q:key}, {q:key:n|1|2}, $q.key) blanked (quantities carry their own source). */
export const speakable = (s: string) => stripMarkers(s.replace(/\{q:[a-z0-9_]+(?::[a-z0-9]+)?\}/gi, ' ').replace(/^\$q\.[a-z0-9_]+$/i, ' '));

export type NumToken = { raw: string; value: number; kind: 'digits' | 'words' | 'magnitude'; index: number; end: number };

const UNIT: Array<[RegExp, number]> = [
  [/^(K|[Tt]housand)$/, 1e3], [/^(M|Mn|[Mm]illion)$/, 1e6], [/^(B|Bn|[Bb]illion)$/, 1e9], [/^(T|Tn|[Tt]rillion)$/, 1e12],
  [/^([Ll]akhs?|लाख|లక్ష)/, 1e5], [/^([Cc]rores?|करोड़|करोड|కోట్ల|కోటి|కోట్లు)/, 1e7], [/^(अरब)/, 1e9], [/^(खरब)/, 1e11],
];
// Single-letter units are upper case only, so "5 m" (metres) is not read as five million.
const UNIT_WORDS = 'K|Mn|M|Bn|B|Tn|T|[Tt]housand|[Mm]illion|[Bb]illion|[Tt]rillion|[Ll]akhs?|[Cc]rores?|लाख|करोड़|करोड|अरब|खरब|లక్ష\\S*|కోట్ల\\S*|కోటి\\S*|కోట్లు';
// Digits not glued to a Latin letter or digit on the left (M2, s01) or a Latin letter on the right (1st, 4K handled as unit).
const DIGITS = new RegExp(`(?<![A-Za-z0-9.,])(\\d{1,3}(?:,\\d{2,3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)(?:\\s?(${UNIT_WORDS})(?![A-Za-z]))?(?![A-Za-z0-9])`, 'gu');

const SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,
};
const SCALE: Record<string, number> = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
const MAGNITUDE: Record<string, number> = { hundreds: 100, thousands: 1e3, millions: 1e6, billions: 1e9, trillions: 1e12 };

/** Spoken English numbers: "twelve thousand", "two hundred and fifty", "1.5 million". Lone words under 10 are skipped (too often not a claim). */
function spelled(text: string): NumToken[] {
  const out: NumToken[] = []; const re = /[A-Za-z]+(?:-[A-Za-z]+)?/g; let m: RegExpExecArray | null;
  let run: { start: number; end: number; total: number; cur: number; words: number; raw: string[] } | null = null;
  const flush = () => {
    if (run) { const v = run.total + run.cur; if (run.words > 1 || v >= 10) out.push({ raw: run.raw.join(' '), value: v, kind: 'words', index: run.start, end: run.end }); }
    run = null;
  };
  while ((m = re.exec(text))) {
    const w = m[0].toLowerCase(); const parts = w.split('-');
    const isNum = parts.every((p) => p in SMALL) || w in SCALE;
    const gap = run ? text.slice(run.end, m.index) : '';
    if (w === 'and' && run && /^\s+$/.test(gap)) continue;
    if (!isNum || (run && !/^[\s,]*(and\s+)?$/i.test(gap))) { flush(); if (!isNum) {
      if (w in MAGNITUDE) out.push({ raw: m[0], value: MAGNITUDE[w], kind: 'magnitude', index: m.index, end: m.index + m[0].length });
      continue; } }
    run ??= { start: m.index, end: m.index, total: 0, cur: 0, words: 0, raw: [] };
    if (w in SCALE) { const s = SCALE[w]; if (s === 100) run.cur = (run.cur || 1) * 100; else { run.total += (run.cur || 1) * s; run.cur = 0; } }
    else run.cur += parts.reduce((n, p) => n + SMALL[p], 0);
    run.words++; run.end = m.index + m[0].length; run.raw.push(m[0]);
  }
  flush();
  return out;
}

/** Every number in a string. `names` (e.g. "Intel 4004") are blanked first so model numbers don't count. */
export function numbers(text: string, lang: string, names: string[] = []): NumToken[] {
  let s = speakable(text);
  for (const n of names) s = s.replace(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (x) => ' '.repeat(x.length));
  const out: NumToken[] = [];
  for (const m of s.matchAll(DIGITS)) {
    let v = Number(m[1].replace(/,/g, ''));
    if (m[2]) { const u = UNIT.find(([re]) => re.test(m[2])); if (u) v *= u[1]; }
    out.push({ raw: m[0].trim(), value: round(v), kind: 'digits', index: m.index!, end: m.index! + m[0].length });
  }
  if (lang === 'en') {
    // "1.5 million" is already a digits token; skip a words token that only repeats its unit.
    for (const t of spelled(s)) if (!out.some((d) => t.index >= d.index && t.index < d.end)) out.push(t);
  }
  return out.sort((a, b) => a.index - b.index);
}
const round = (v: number) => Math.round(v * 1e6) / 1e6;

/** Same value, allowing display rounding ("1.2 M" for 1,200,000; "134 B"). */
export const sameValue = (a: number, b: number, tol = 0.005) => a === b || Math.abs(a - b) <= Math.abs(b) * tol;
/** "billions" is covered by any value from 1e9 up to (not including) 1e12. */
export const inMagnitude = (mag: number, v: number) => v >= mag && v < mag * 1000;

/** A string the viewer reads or hears, with where it came from. */
export type Spot = {scene: string; where: string; text: string; lang: string};
/** Prop keys that hold layout, timing or ids, not claims. */
export const SKIP_KEYS = new Set(['at', 'cue', 'id', 'from', 'to', 'src', 'pose', 'poses', 'tone', 'shape', 'size', 'align', 'facing', 'scale', 'box', 'x', 'y', 'w', 'h', 'weight', 'bend', 'height', 'tickStep', 'decimals', 'variant', 'url', 'icon', 'name', 'zoomIcon', 'kind', 'compare', 'accent', 'draw',
  'currency', 'system', 'compact', 'layout', 'map', 'style', 'zoom', 'asOf', 'source', 'lon', 'lat', 'color', 'colour', 'image', 'asset']);
const isTimeKey = (k: string) => k === 'at' || /At$/.test(k);
/** Components whose strings are citations, not claims. */
export const CITATION_COMPONENTS = new Set(['Sources']);

const pickLang = (o: Record<string, unknown>, lang: string, base = 'en') => (typeof o[lang] === 'string' ? (o[lang] as string) : ((o[base] ?? '') as string));

function walk(v: unknown, path: string, lang: string, push: (where: string, text: string) => void, base = 'en') {
  if (typeof v === 'string') { if (!v.startsWith('$text.')) push(path, v); return; }
  if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${path}[${i}]`, lang, push, base)); return; }
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o[base] === 'string' && Object.values(o).every((x) => typeof x === 'string')) { push(path, pickLang(o, lang, base)); return; }
    for (const [k, x] of Object.entries(o)) if (!SKIP_KEYS.has(k) && !isTimeKey(k)) walk(x, path ? `${path}.${k}` : k, lang, push, base);
  }
}

/** All narration and on-screen strings of a scene in one language (falls back to the base language where one is missing). */
export function spots(scene: Scene, lang: string, base = 'en'): Spot[] {
  const out: Spot[] = [];
  const push = (where: string, text: string) => out.push({scene: scene.id, where, text, lang});
  if (scene.narration) push('narration', pickLang(scene.narration, lang, base));
  for (const [k, t] of Object.entries(scene.text ?? {})) push(`text.${k}`, pickLang(t, lang, base));
  if (!CITATION_COMPONENTS.has(scene.component)) walk(scene.props, 'props', lang, push, base);
  return out;
}
/** On-screen strings only (no narration). */
export const screenSpots = (scene: Scene, lang: string, base = 'en') => spots(scene, lang, base).filter((s) => s.where !== 'narration');

/** Per-component hook: which numbers in its props are data (bars, counters, map values). Registry entries may export `facts`. */
export type FactsHook = (props: Record<string, any>) => Array<{where: string; value: number}>;

/** Default: every number under a key named `value` or `values` (number, array or record), anywhere in props. */
export const defaultFacts: FactsHook = (props) => {
  const out: Array<{where: string; value: number}> = [];
  const visit = (v: unknown, path: string, data: boolean) => {
    if (typeof v === 'number') { if (data) out.push({where: path, value: v}); return; }
    if (Array.isArray(v)) { v.forEach((x, i) => visit(x, `${path}[${i}]`, data)); return; }
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!isTimeKey(k)) visit(x, `${path}.${k}`, data || k === 'value' || k === 'values');
  };
  visit(props, '', false);
  return out.map((d) => ({...d, where: `props${d.where}`}));
};

/** Numbers drawn from data props rather than text. */
export function dataNumbers(scene: Scene, hook: FactsHook = defaultFacts) {
  return hook(scene.props as Record<string, any>).map((d) => (d.where.startsWith('props') ? d : {...d, where: `props.${d.where}`}));
}
