/**
 * Quantities: physical numbers stored once (with their source) and rendered per language.
 *
 * Default rule: both unit systems always on screen; English narration speaks US units when the channel's
 * audience is in the US (or no country is set), every other language speaks metric. Channels change it with
 * channel.yaml `units` (and number grouping with `locales`).
 *
 *   storyboard.quantities = {"height": {"value": 8849, "unit": "m", "source": "everest-height"}}
 *
 *   On screen (scene.text strings):  "{q:height}"  -> en (US units) "29,000 ft · 8,849 m"; metric languages "8,849 m · 29,000 ft"
 *                     whole prop value "$q.height" -> the same, without going through scene.text
 *   Narration:                        "{q:height}"  -> en (US units) "twenty-nine thousand feet"; others the metric number + unit
 *                                     "{q:height:n}" -> the number only (spoken system), for languages
 *                                                      where the unit word must be inflected by hand.
 *   Big display numbers:              "{q:height:1}" / "{q:height:2}" -> first / second system of the written form
 *                                                      (e.g. big = :1, sub line = :2). The validator wants both in the scene.
 * The narration never gets "about"/"almost" added: the writer keeps the hedge word next to the token.
 * Time units (s, ms, µs, ns) are universal and stay plain text.
 */
import {z} from 'zod';

export const UNITS = ['km', 'm', 'mi', 'ft', 'kg', 'lb', 'C', 'F', 'km/h', 'mph'] as const;
export const Unit = z.enum(UNITS);
export type Unit = z.infer<typeof Unit>;

export const Quantity = z
  .object({
    value: z.number(),
    unit: Unit,
    /** Where the number comes from (claim id or URL). Required by the research skill; optional here. */
    source: z.string().optional(),
    /** Exact value to show for the other system, when the plain conversion is not the figure you want (e.g. 12,550 mi). */
    alt: z.number().optional(),
    /** Shown before each written value, e.g. "±" or "~". Never spoken. */
    prefix: z.string().optional(),
    /** Significant figures for written values. Default 3. */
    digits: z.number().int().min(1).max(6).optional(),
    /** Significant figures for the spoken value. Default: 2, rounded to half-steps (12,551 -> 12,500). */
    spokenDigits: z.number().int().min(1).max(6).optional(),
  })
  .strict();
export type Quantity = z.infer<typeof Quantity>;
export type Quantities = Record<string, Quantity>;

export type System = 'metric' | 'us';
const SYSTEM: Record<Unit, System> = {km: 'metric', m: 'metric', kg: 'metric', C: 'metric', 'km/h': 'metric', mi: 'us', ft: 'us', lb: 'us', F: 'us', mph: 'us'};
/** Counterpart unit in the other system. */
export const PAIR: Record<Unit, Unit> = {km: 'mi', mi: 'km', m: 'ft', ft: 'm', kg: 'lb', lb: 'kg', C: 'F', F: 'C', 'km/h': 'mph', mph: 'km/h'};
const TO_BASE: Record<Unit, number> = {km: 1000, m: 1, mi: 1609.344, ft: 0.3048, kg: 1, lb: 0.45359237, 'km/h': 1 / 3.6, mph: 0.44704, C: 1, F: 1};

export const convert = (v: number, from: Unit, to: Unit): number => {
  if (from === to) return v;
  if (from === 'C' && to === 'F') return (v * 9) / 5 + 32;
  if (from === 'F' && to === 'C') return ((v - 32) * 5) / 9;
  if (PAIR[from] !== to) throw new Error(`cannot convert ${from} to ${to}`);
  return (v * TO_BASE[from]) / TO_BASE[to];
};

export const roundSig = (v: number, sig: number): number => {
  if (v === 0 || !Number.isFinite(v)) return v;
  const p = Math.floor(Math.log10(Math.abs(v))) - sig + 1;
  const f = Math.pow(10, p);
  return +(Math.round(v / f) * f).toFixed(Math.max(0, -p));
};

/** Spoken rounding: `sig` significant figures, with the last step halved (12,551 -> 12,500; 983 -> 980; sig 1: 983 -> 1,000). */
export const roundSpoken = (v: number, sig = 2): number => {
  if (v === 0 || !Number.isFinite(v)) return v;
  const a = Math.abs(v);
  if (a < 10 && sig <= 2) return Math.sign(v) * (a >= 3 ? Math.round(a) : Math.round(a * 2) / 2);
  const p = Math.floor(Math.log10(a)) - sig + 1;
  const step = sig === 1 ? Math.pow(10, p) : Math.pow(10, p) / 2;
  return +(Math.round(v / step) * step).toFixed(Math.max(0, -Math.floor(Math.log10(step))));
};

/**
 * Per-channel unit and number-format settings (channel.yaml `units`, `locales`). Defaults: English speaks US units
 * (metric when audience.country is not a US-units country), every other language metric; built-in grouping locales
 * below (Indian grouping for hi/te), any other language groups as en-US unless `locales` sets it.
 */
const UNIT_SYSTEM: Record<string, System> = {en: 'us'};
const LOCALE: Record<string, string> = {en: 'en-US', hi: 'en-IN', te: 'en-IN'};
/** Countries that use US customary units day to day. */
export const US_UNIT_COUNTRIES = new Set(['US', 'LR', 'MM']);
/**
 * `country` (channel.yaml audience.country) sets the English default: US units for US_UNIT_COUNTRIES or no country,
 * metric otherwise. Explicit `units` always win.
 */
export const configureQuantities = (c: {units?: Record<string, System>; locales?: Record<string, string>; country?: string}) => {
  if (c.country) UNIT_SYSTEM.en = US_UNIT_COUNTRIES.has(c.country.toUpperCase()) ? 'us' : 'metric';
  Object.assign(UNIT_SYSTEM, c.units ?? {});
  Object.assign(LOCALE, c.locales ?? {});
};

/** Language -> spoken system (and the system written first on screen). */
export const spokenSystem = (lang: string): System => UNIT_SYSTEM[lang] ?? 'metric';
export const fmtNum = (v: number, lang: string): string =>
  new Intl.NumberFormat(LOCALE[lang] ?? 'en-US', {maximumFractionDigits: 2}).format(v);

const ABBR: Record<Unit, string> = {km: 'km', m: 'm', mi: 'mi', ft: 'ft', kg: 'kg', lb: 'lb', C: '°C', F: '°F', 'km/h': 'km/h', mph: 'mph'};
const fmtWritten = (v: number, u: Unit, lang: string, prefix = '') => (u === 'C' || u === 'F' ? `${prefix}${fmtNum(v, lang)}${ABBR[u]}` : `${prefix}${fmtNum(v, lang)} ${ABBR[u]}`);

/** Value of a quantity in a system: the stored value, its `alt`, or a conversion. */
const valueIn = (q: Quantity, sys: System): {v: number; u: Unit; exact: boolean} => {
  if (SYSTEM[q.unit] === sys) return {v: q.value, u: q.unit, exact: true};
  const u = PAIR[q.unit];
  return q.alt !== undefined ? {v: q.alt, u, exact: true} : {v: convert(q.value, q.unit, u), u, exact: false};
};

/** On-screen form: both systems, the language's spoken system first. `part` 1 or 2 returns one of them. */
export const written = (q: Quantity, lang: string, part?: 1 | 2): string => {
  const sig = q.digits ?? 3;
  const order: System[] = spokenSystem(lang) === 'us' ? ['us', 'metric'] : ['metric', 'us'];
  return (part ? [order[part - 1]] : order)
    .map((sys) => {
      const {v, u, exact} = valueIn(q, sys);
      return fmtWritten(exact && q.digits === undefined ? v : roundSig(v, sig), u, lang, q.prefix);
    })
    .join(' · ');
};

/* ---------- English number words ---------- */
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const below1000 = (n: number): string => {
  const h = Math.floor(n / 100), r = n % 100;
  const rest = r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? `-${ONES[r % 10]}` : '');
  return h ? `${ONES[h]} hundred${r ? ` ${rest}` : ''}` : rest;
};
/** 12500 -> "twelve thousand five hundred"; 1000 -> "a thousand"; 4.5 -> "four point five". */
export const numberWords = (v: number): string => {
  if (v < 0) return `minus ${numberWords(-v)}`;
  if (!Number.isInteger(v)) {
    const [i, d] = String(+v.toFixed(2)).split('.');
    return `${numberWords(+i)} point ${[...d].map((c) => ONES[+c]).join(' ')}`;
  }
  if (v === 0) return 'zero';
  for (const [n, w] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand'], [100, 'hundred']] as const) if (v === n) return `a ${w}`;
  const parts: string[] = [];
  for (const [n, w] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']] as const) {
    if (v >= n) { parts.push(`${below1000(Math.floor(v / n))} ${w}`); v %= n; }
  }
  if (v) parts.push(below1000(v));
  return parts.join(' ');
};

const SPOKEN_UNIT: Record<string, Partial<Record<Unit, [string, string]>>> = {
  // [singular, plural]
  en: {mi: ['mile', 'miles'], ft: ['foot', 'feet'], lb: ['pound', 'pounds'], F: ['degree Fahrenheit', 'degrees Fahrenheit'], mph: ['mile an hour', 'miles an hour'],
       km: ['kilometer', 'kilometers'], m: ['meter', 'meters'], kg: ['kilogram', 'kilograms'], C: ['degree Celsius', 'degrees Celsius'], 'km/h': ['kilometer an hour', 'kilometers an hour']},
  hi: {km: ['किलोमीटर', 'किलोमीटर'], m: ['मीटर', 'मीटर'], kg: ['किलो', 'किलो'], C: ['डिग्री सेल्सियस', 'डिग्री सेल्सियस'], 'km/h': ['किलोमीटर प्रति घंटा', 'किलोमीटर प्रति घंटा']},
  te: {km: ['కిలోమీటర్', 'కిలోమీటర్లు'], m: ['మీటర్', 'మీటర్లు'], kg: ['కిలో', 'కిలోలు'], C: ['డిగ్రీ సెల్సియస్', 'డిగ్రీల సెల్సియస్'], 'km/h': ['కిలోమీటర్ వేగం', 'కిలోమీటర్ల వేగం']},
};

/** Spoken value and unit in the language's spoken system. */
export const spokenValue = (q: Quantity, lang: string): {v: number; u: Unit} => {
  const {v, u} = valueIn(q, spokenSystem(lang));
  return {v: roundSpoken(v, q.spokenDigits ?? 2), u};
};

/** Narration form. English: words ("twelve thousand five hundred miles"). Hindi/Telugu: digits + unit word (TTS reads digits well). */
export const spoken = (q: Quantity, lang: string, numberOnly = false): string => {
  const {v, u} = spokenValue(q, lang);
  const num = lang === 'en' ? numberWords(v) : fmtNum(v, lang);
  if (numberOnly) return num;
  const words = SPOKEN_UNIT[lang]?.[u] ?? SPOKEN_UNIT.en[u]!;
  return `${num} ${v === 1 ? words[0] : words[1]}`;
};

/* ---------- Tokens ---------- */
export const Q_TOKEN_RE = /\{q:([a-z0-9_]+)(?::(n|1|2))?\}/gi;
export const Q_PROP_RE = /^\$q\.([a-z0-9_]+)$/i;

/** Replace {q:key} in narration with the spoken form. Unknown keys are left as "?key" and reported. */
export const expandNarration = (s: string, lang: string, qs: Quantities, onMissing?: (k: string) => void): string =>
  s.replace(Q_TOKEN_RE, (_, k: string, mod?: string) => {
    const q = qs[k];
    if (!q) { onMissing?.(k); return `?${k}`; }
    return spoken(q, lang, mod === 'n');
  });

/** Replace {q:key} in on-screen text, or a whole "$q.key" value, with the written (both systems) form. */
export const expandText = (s: string, lang: string, qs: Quantities, onMissing?: (k: string) => void): string => {
  const whole = Q_PROP_RE.exec(s);
  if (whole) {
    const q = qs[whole[1]];
    if (!q) { onMissing?.(whole[1]); return `?${whole[1]}`; }
    return written(q, lang);
  }
  return s.replace(Q_TOKEN_RE, (_, k: string, mod?: string) => {
    const q = qs[k];
    if (!q) { onMissing?.(k); return `?${k}`; }
    return written(q, lang, mod === '1' ? 1 : mod === '2' ? 2 : undefined);
  });
};

/** Keys referenced by {q:key} or "$q.key" in a string. */
export const quantityRefs = (s: string): string[] => {
  const out = [...s.matchAll(Q_TOKEN_RE)].map((m) => m[1]);
  const whole = Q_PROP_RE.exec(s);
  if (whole) out.push(whole[1]);
  return out;
};

/* ---------- Hand-typed unit detection ---------- */
const NUMWORD = '(?:\\d[\\d,.]*|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|half|few|several|many|dozen)';
const EN_UNITS = '(?:miles?|mi|feet|foot|ft|inch(?:es)?|yards?|yd|kilomet(?:er|re)s?|km|met(?:er|re)s?|centimet(?:er|re)s?|cm|millimet(?:er|re)s?|mm|pounds?|lbs?|ounces?|oz|kilograms?|kilos?|kg|grams?|tonnes?|mph|km/h|kph|degrees?\\s+(?:fahrenheit|celsius)|°\\s?[CF])';
const EN_UNIT_RE = new RegExp(`(?:\\b${NUMWORD}[\\s-]+${EN_UNITS}\\b|\\b\\d[\\d,.]*\\s?(?:mi|ft|km|m|kg|lb|lbs|mph|°[CF])\\b|\\b(?:by|for|of|in)\\s+(?:miles|kilomet(?:er|re)s|feet|met(?:er|re)s)\\b|\\b(?:miles|feet|kilomet(?:er|re)s|met(?:er|re)s)\\s+(?:off|away|long|wide|high|tall|deep|above|below|per)\\b)`, 'gi');
const IN_UNIT_RE = /(?:किलोमीटर|मीटर|मील|फ़ुट(?![\u0900-\u097F])|फुट(?![\u0900-\u097F])|किलो|पाउंड|डिग्री|కిలోమీటర్\S*|మీటర్\S*|మైళ్ల\S*|మైలు\S*|అడుగుల\S*|అడుగులు|కిలో\S*|డిగ్రీ\S*)/g;

/**
 * Unit words typed by hand (not produced by a {q:key} token). A {q:key:n} directly followed by a unit word
 * (hand-inflected, for Telugu/Hindi grammar) is allowed.
 */
export const handTypedUnits = (s: string, lang: string): string[] => {
  const masked = s.replace(/\{q:[a-z0-9_]+:n\}\s*\S+/gi, ' QN ').replace(Q_TOKEN_RE, ' Q ').replace(/\{#[a-z0-9_-]+\}/gi, '');
  const re = lang === 'en' ? EN_UNIT_RE : new RegExp(`${EN_UNIT_RE.source}|${IN_UNIT_RE.source}`, 'gi');
  return [...masked.matchAll(re)].map((m) => m[0].trim());
};
