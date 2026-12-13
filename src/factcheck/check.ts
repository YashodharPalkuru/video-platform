// Storyboard + claims sheet checker. Pure: returns issues; cli/facts.ts prints them and sets the exit code.
import type {Scene, Storyboard} from '../schema/storyboard';
import type {FactCheckRules} from '../schema/channel';
import type {VoiceManifest} from '../engine/voice-types';
import {estimateVoice, pick} from '../engine/plan';
import {stageGates, type ClaimsSheetT, type ClaimT, type SourceT, type Stage} from './claims';
import {dataNumbers, inMagnitude, numbers, sameValue, screenSpots, speakable, spots, CITATION_COMPONENTS, type FactsHook, type NumToken} from './extract';

/** Today on this machine's calendar (YYYY-MM-DD). Not UTC: a writer east of UTC is already on tomorrow's date and
 *  stamps claims with it. CHECKED_IN_FUTURE also allows one day, since the writer and the checker may sit in different zones. */
export const localToday = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export type Level = 'error' | 'warn' | 'info';
export type Issue = {level: Level; code: string; message: string; scene?: string; claim?: string; where?: string; lang?: string};

/** Defaults; a channel overrides them in channel.yaml `factcheck`. */
export const DEFAULT_RULES: FactCheckRules = {
  wpm: {target: 155, max: 175},
  sceneSeconds: 15,
  screenWords: 6,
  readWordsPerSecond: 3,
  coldOpenSeconds: 45,
  langRatio: 1.4,
  maxSourceAgeDays: 365,
  shortSentenceShare: [0.45, 0.65],
  banned: ['like and subscribe', 'smash that'],
  sections: [],
};

/** Words that mark a spoken estimate (English). Magnitude words ("billions") already hedge. */
const HEDGE = /\b(about|roughly|around|nearly|almost|approximately|estimated?|some|up to|more than|over|under|less than|hundreds|thousands|millions|billions|trillions)\b/i;
const MARKER = /\[VERIFY\]|\bTODO\b|\bTBD\b|\bXXX\b/;
/** Script each language must be written in. Languages not listed are not script-checked. */
export const SCRIPTS: Record<string, [RegExp, string]> = {
  hi: [/[ऀ-ॿ]/, 'Devanagari'], mr: [/[ऀ-ॿ]/, 'Devanagari'], ne: [/[ऀ-ॿ]/, 'Devanagari'],
  te: [/[ఀ-౿]/, 'Telugu'], ta: [/[஀-௿]/, 'Tamil'], kn: [/[ಀ-೿]/, 'Kannada'], ml: [/[ഀ-ൿ]/, 'Malayalam'],
  bn: [/[ঀ-৿]/, 'Bengali'], gu: [/[઀-૿]/, 'Gujarati'], pa: [/[਀-੿]/, 'Gurmukhi'], or: [/[଀-୿]/, 'Odia'],
  ar: [/[؀-ۿ]/, 'Arabic'], ur: [/[؀-ۿ]/, 'Arabic'], ru: [/[Ѐ-ӿ]/, 'Cyrillic'], ja: [/[぀-ヿ一-鿿]/, 'Japanese'], zh: [/[一-鿿]/, 'Han'], ko: [/[가-힯]/, 'Hangul'],
};

export type CheckOptions = {
  stage?: Stage;                                   // draft (default) | voice | upload
  today?: string;                                  // YYYY-MM-DD; tests pin it
  langs?: string[];                                // channel languages; default storyboard meta.langs
  voice?: Record<string, VoiceManifest>;           // real timing, when the voice exists
  targetMinutes?: [number, number];                // e.g. [5, 8] for a full video; omit for demos
  rules?: Partial<FactCheckRules>;
  facts?: Record<string, FactsHook>;               // per-component data-number hooks from the registry
};

/** Seconds of speech per scene: real voice timing if given, else the estimate the planner uses. */
export function sceneSeconds(scene: Scene, lang: string, voice?: VoiceManifest, base = 'en') {
  const text = pick(scene.narration, lang, base);
  const speech = voice?.scenes[scene.id]?.durationSec ?? (text ? estimateVoice(text, lang).durationSec : 0);
  const d = scene.duration;
  return {speech, total: d.fixed ?? Math.max(d.min, speech + d.padBefore + d.padAfter)};
}

const wordsOf = (s: string) => speakable(s).split(/\s+/).filter(Boolean);
const sentences = (s: string) => speakable(s).split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);

export function check(sb: Storyboard, sheet: ClaimsSheetT | null, opts: CheckOptions = {}): Issue[] {
  const base = sb.meta.base ?? 'en';
  const baseNarr = (s: Scene) => s.narration?.[base] ?? '';
  const R: FactCheckRules = {...DEFAULT_RULES, ...opts.rules};
  const stage = opts.stage ?? 'draft'; const strict = stage !== 'draft';
  const today = opts.today ?? localToday();
  const langs = opts.langs ?? sb.meta.langs;
  const slug = sb.meta.slug;
  const out: Issue[] = []; const add = (i: Issue) => out.push(i);
  const sceneIds = new Set(sb.scenes.map((s) => s.id));
  const claims = sheet?.claims ?? [];
  const used = new Set<string>();
  const hook = (s: Scene) => opts.facts?.[s.component];

  if (!sheet) add({level: strict ? 'error' : 'warn', code: 'NO_CLAIMS_SHEET', message: `no claims sheet for "${slug}". Create one: vp facts init ${slug}`});
  else if (sheet.story !== slug) add({level: 'error', code: 'SHEET_STORY_MISMATCH', message: `claims sheet is for "${sheet.story}", storyboard is "${slug}"`});

  // 1. Every number (spoken, on screen, or in chart data) is covered by a claim for that scene, or exempted.
  const names = sheet?.names ?? [];
  const exempt = sheet?.exempt ?? [];
  const claimsFor = (scene: string) => claims.filter((c) => c.scenes.includes(scene));
  const isExempt = (scene: string, value: number, text: string) => exempt.some((e) => (!e.scene || e.scene === scene) && ((e.value != null && sameValue(value, e.value)) || (e.phrase != null && text.toLowerCase().includes(e.phrase.toLowerCase()))));
  const cover = (scene: string, tok: NumToken | {value: number; kind: 'data'}, text: string, span?: [number, number]): ClaimT | undefined =>
    claimsFor(scene).find((c) =>
      (c.values ?? []).some((v) => (tok.kind === 'magnitude' ? inMagnitude(tok.value, v) : sameValue(tok.value, v))) ||
      (span && (c.phrases ?? []).some((p) => { const t = speakable(text).toLowerCase(); let i = t.indexOf(p.toLowerCase()); while (i >= 0) { if (i <= span[0] && i + p.length >= span[1]) return true; i = t.indexOf(p.toLowerCase(), i + 1); } return false; })));

  for (const scene of sb.scenes) {
    for (const sp of spots(scene, base, base)) {
      for (const tok of numbers(sp.text, base, names)) {
        const c = cover(scene.id, tok, sp.text, [tok.index, tok.end]);
        if (c) used.add(c.id);
        else if (!isExempt(scene.id, tok.value, sp.text)) add({level: 'error', code: 'NUMBER_UNSOURCED', scene: scene.id, where: sp.where, message: `"${tok.raw}" has no claim in the claims sheet for this scene`});
      }
      for (const c of claimsFor(scene.id)) if ((c.phrases ?? []).some((p) => speakable(sp.text).toLowerCase().includes(p.toLowerCase()))) used.add(c.id);
      if (MARKER.test(sp.text)) add({level: strict ? 'error' : 'warn', code: 'MARKER_LEFT', scene: scene.id, where: sp.where, lang: base, message: `placeholder left in text: ${sp.text.match(MARKER)![0]}`});
    }
    for (const d of dataNumbers(scene, hook(scene))) {
      const c = cover(scene.id, {value: d.value, kind: 'data'}, '');
      if (c) used.add(c.id);
      else if (!isExempt(scene.id, d.value, '')) add({level: 'error', code: 'DATA_UNSOURCED', scene: scene.id, where: d.where, message: `chart/number value ${d.value} has no claim for this scene`});
    }
  }

  // 1b. Quantities ($q / {q:}) carry their own source: a claim id or a URL.
  for (const [k, q] of Object.entries(sb.quantities)) {
    if (!q.source) add({level: strict ? 'error' : 'warn', code: 'QUANTITY_UNSOURCED', where: `quantities.${k}`, message: `quantity "${k}" has no source (claim id or URL)`});
    else if (claims.some((c) => c.id === q.source)) used.add(q.source);
    else if (!/^https:\/\//.test(q.source) && sheet) add({level: 'warn', code: 'QUANTITY_SOURCE_UNKNOWN', where: `quantities.${k}`, message: `source "${q.source}" is not a claim id in the claims sheet or an https URL`});
  }

  // 2. Claims are sourced, fresh, verified by a person.
  for (const c of claims) {
    const at = {claim: c.id};
    for (const s of c.scenes) if (!sceneIds.has(s)) add({...at, level: 'error', code: 'CLAIM_UNKNOWN_SCENE', message: `claim refers to scene "${s}", which is not in the storyboard`});
    if (!c.sources.length) add({...at, level: 'error', code: 'CLAIM_NO_SOURCE', message: 'claim has no source'});
    for (const s of c.sources) if (!s.url.startsWith('https://')) add({...at, level: 'error', code: 'SOURCE_NOT_HTTPS', message: `source is not https: ${s.url}`});
    if (c.sources.length && !c.sources.some((s) => s.type === 'primary')) add({...at, level: 'info', code: 'NO_PRIMARY_SOURCE', message: 'no primary source; fine for context, weak for a headline number'});
    const age = (Date.parse(today) - Date.parse(c.checked)) / 864e5;
    if (age < -1) add({...at, level: 'error', code: 'CHECKED_IN_FUTURE', message: `checked date ${c.checked} is after ${today}`});
    else if (age > R.maxSourceAgeDays) add({...at, level: 'warn', code: 'CHECK_STALE', message: `sources last checked ${c.checked} (${Math.round(age)} days ago); re-check before voicing`});
    if (c.confidence === 'low') add({...at, level: strict ? 'error' : 'warn', code: 'LOW_CONFIDENCE', message: 'confidence is low: find a better source, soften the wording, or cut it'});
    if (c.status === 'WRONG' || c.status === 'UNVERIFIED') add({...at, level: 'error', code: `STATUS_${c.status}`, message: c.status === 'WRONG' ? 'research found the source contradicts this claim; use the rewrite' : 'no acceptable source found; cut it'});
    if (c.status === 'STALE') add({...at, level: strict ? 'error' : 'warn', code: 'STATUS_STALE', message: 'figure is older than 12 months: re-check, or say "as of <year>"'});
    if (c.status === 'WEAK') add({...at, level: 'warn', code: 'STATUS_WEAK', message: 'weak sourcing: hedge in the same clause and name the source, or cut'});
    if (c.status === 'ESTIMATE' && !c.scenes.some((id) => HEDGE.test(speakable(baseNarr(sb.scenes.find((x) => x.id === id) ?? ({} as Scene)))))) add({...at, level: 'warn', code: 'ESTIMATE_UNHEDGED', message: 'an estimate is spoken without "about / roughly / around / nearly"'});
    if (!c.status) add({...at, level: 'info', code: 'NO_STATUS', message: 'no research status (VERIFIED, ESTIMATE, WEAK…)'});
    if (c.sources.length && c.sources.every((s) => s.type === 'tertiary')) add({...at, level: strict ? 'error' : 'warn', code: 'TERTIARY_ONLY', message: 'only tertiary sources (Wikipedia etc.); find the primary it cites'});
    if (c.onScreenCite && wordsOf(c.onScreenCite).length > R.screenWords) add({...at, level: 'warn', code: 'CITE_LONG', message: `on-screen cite is over ${R.screenWords} words`});
    if (!c.verified) add({...at, level: strict ? 'error' : 'warn', code: 'CLAIM_UNVERIFIED', message: 'not verified by a person yet (set verified + verifiedBy after reading the sources)'});
    else if (!c.verifiedBy) add({...at, level: 'error', code: 'VERIFIED_WITHOUT_NAME', message: 'verified is true but verifiedBy is empty'});
    if (MARKER.test(c.text)) add({...at, level: strict ? 'error' : 'warn', code: 'MARKER_LEFT', message: 'claim text still has a placeholder'});
    if (sheet && !used.has(c.id)) add({...at, level: 'warn', code: 'CLAIM_UNUSED', message: 'no number or phrase in its scenes matches this claim (stale claim, or add values/phrases)'});
  }

  // 3. Other languages are complete: translated, in the right script, same numbers as en.
  const others = langs.filter((l) => l !== base);
  for (const scene of sb.scenes) {
    const en = spots(scene, base, base);
    for (const lang of others) {
      const tr = spots(scene, lang, base);
      tr.forEach((sp, i) => {
        const src = en[i]?.text ?? '';
        if (/[A-Za-z]{3,}/.test(speakable(src)) && isLocalized(scene, sp.where, base)) {
          const script = SCRIPTS[lang.split('-')[0]];
          if (src === sp.text) add({level: 'error', code: 'UNTRANSLATED', scene: scene.id, where: sp.where, lang, message: `${lang} text is missing or identical to ${base}`});
          else if (script && !script[0].test(sp.text)) add({level: 'error', code: 'WRONG_SCRIPT', scene: scene.id, where: sp.where, lang, message: `${lang} text has no ${script[1]} letters`});
        }
        if (MARKER.test(sp.text)) add({level: strict ? 'error' : 'warn', code: 'MARKER_LEFT', scene: scene.id, where: sp.where, lang, message: `placeholder left in ${lang} text`});
      });
      const a = valueSet(en, base, names), b = valueSet(tr, lang, names);
      const missing = [...a].filter((v) => ![...b].some((x) => sameValue(x, v))), extra = [...b].filter((v) => ![...a].some((x) => sameValue(x, v)));
      if (missing.length || extra.length) add({level: 'warn', code: 'NUMBERS_DIFFER', scene: scene.id, lang, message: `${lang} numbers differ from ${base}${missing.length ? `; missing ${missing.join(', ')}` : ''}${extra.length ? `; extra ${extra.join(', ')}` : ''}`});
    }
  }

  // 4. Reading speed and pacing.
  const total: Record<string, number> = Object.fromEntries(langs.map((l) => [l, 0]));
  for (const scene of sb.scenes) {
    for (const lang of langs) {
      const {speech, total: secs} = sceneSeconds(scene, lang, opts.voice?.[lang], base);
      total[lang] += secs;
      if (lang !== base) continue;
      if (speech > R.sceneSeconds) add({level: 'warn', code: 'SCENE_TOO_LONG', scene: scene.id, message: `about ${speech.toFixed(1)} s of narration on one scene; split it (aim 4-12 s, something new on screen each time)`});
      const screenWords = screenSpots(scene, base, base).reduce((n, s) => n + wordsOf(s.text).length, 0);
      if (secs > 0 && screenWords / secs > R.readWordsPerSecond) add({level: 'warn', code: 'SCREEN_TEXT_TOO_FAST', scene: scene.id, message: `${screenWords} on-screen words in ${secs.toFixed(1)} s (> ${R.readWordsPerSecond}/s); cut text or hold the scene longer`});
      for (const [k, t] of Object.entries(scene.text)) if (wordsOf(t[base] ?? '').length > R.screenWords) add({level: 'warn', code: 'SCREEN_TEXT_LONG', scene: scene.id, where: `text.${k}`, message: `on-screen text is ${wordsOf(t[base] ?? '').length} words (max ${R.screenWords}); it should label, not repeat the narration`});
      const clip = opts.voice?.[base]?.scenes[scene.id];
      if (clip && speech > 1) {
        const wpm = wordsOf(baseNarr(scene)).length / (speech / 60);
        if (wpm > R.wpm.max) add({level: 'warn', code: 'VOICE_TOO_FAST', scene: scene.id, message: `voice runs ${Math.round(wpm)} wpm (target ${R.wpm.target}, max ${R.wpm.max})`});
      }
    }
  }
  for (const lang of others) if (total[base] > 0 && total[lang] > total[base] * R.langRatio) add({level: 'warn', code: 'TRANSLATION_LONG', lang, message: `${lang} runs ${total[lang].toFixed(0)} s vs ${base} ${total[base].toFixed(0)} s (> ${R.langRatio}×); tighten the translation`});

  // 5. Script style (en narration) and structure.
  const narr = sb.scenes.map((s) => speakable(baseNarr(s))).join(' ');
  const low = narr.toLowerCase();
  for (const b of R.banned) if (low.includes(b.toLowerCase())) add({level: 'error', code: 'BANNED_WORD', message: `banned in narration: "${b}"`, scene: sb.scenes.find((s) => baseNarr(s).toLowerCase().includes(b.toLowerCase()))?.id});
  for (const scene of sb.scenes) {
    if (/[()]/.test(baseNarr(scene))) add({level: 'warn', code: 'NARRATION_PARENS', scene: scene.id, message: 'parentheses in narration; write for the ear'});
    const caps = speakable(baseNarr(scene)).match(/\b[A-Z]{6,}\b/g)?.filter((w) => !names.some((n) => n.includes(w)));
    if (caps?.length) add({level: 'warn', code: 'ALL_CAPS', scene: scene.id, message: `ALL-CAPS in narration: ${caps.join(', ')}`});
  }
  const sents = sb.scenes.flatMap((s) => sentences(baseNarr(s)));
  const short = sents.filter((s) => s.split(/\s+/).length <= 10).length / (sents.length || 1);
  const [lo, hi] = R.shortSentenceShare;
  add({level: opts.targetMinutes && (short < lo || short > hi) ? 'warn' : 'info', code: 'SHORT_SENTENCES', message: `${Math.round(short * 100)}% of sentences are 10 words or fewer (aim ${lo * 100}-${hi * 100}%)`});
  const words = wordsOf(narr).length;
  if (opts.targetMinutes) {
    const [a, b] = opts.targetMinutes; const min = words / R.wpm.target;
    if (min < a || min > b) add({level: 'warn', code: 'LENGTH_OFF_TARGET', message: `${words} words ≈ ${min.toFixed(1)} min at ${R.wpm.target} wpm (target ${a}-${b} min = ${a * R.wpm.target}-${b * R.wpm.target} words)`});
    const present = new Set(sb.scenes.map((s) => s.section).filter(Boolean));
    for (const sec of R.sections) if (!present.has(sec)) add({level: 'warn', code: 'SECTION_MISSING', message: `no scene tagged section "${sec}"`});
  }
  let t = 0; let openEnds = 0;
  for (const s of sb.scenes) { t += sceneSeconds(s, base, opts.voice?.[base]).total; if (s.section === 'cold_open') openEnds = t; }
  if (openEnds > R.coldOpenSeconds) add({level: 'warn', code: 'COLD_OPEN_LONG', message: `cold open runs to ${openEnds.toFixed(0)} s (aim ≤ ${R.coldOpenSeconds} s and state the payoff by then)`});

  // 6. Sources end card lists every source of a used claim.
  const card = sb.scenes.filter((s) => CITATION_COMPONENTS.has(s.component)).map((s) => s.props as {items?: Array<{url?: string}>});
  const need = sourceList(sb, {...(sheet ?? {story: slug, claims: []}), claims: claims.filter((c) => used.has(c.id))});
  if (!card.length) add({level: 'info', code: 'NO_SOURCES_CARD', message: `no Sources end card in the storyboard (vp facts sources ${slug}); the description must then carry the list`});
  else {
    const have = new Set(card.flatMap((c) => (c.items ?? []).map((i) => i.url)).filter(Boolean));
    for (const s of need) if (!have.has(s.url)) add({level: 'warn', code: 'SOURCES_CARD_INCOMPLETE', message: `Sources card is missing ${s.publisher}: ${s.url}`});
  }

  // 7. Human sign-offs for the stage.
  for (const g of stageGates(stage, langs, base)) if (!sheet?.signoff?.[g]) add({level: 'error', code: 'SIGNOFF_MISSING', message: `"${g}" gate has no sign-off (required at stage ${stage})`});

  return out;
}

function isLocalized(scene: Scene, where: string, base = 'en') {
  if (where === 'narration' || where.startsWith('text.')) return true;
  const v = where.split(/\.|\[|\]/).filter(Boolean).reduce<any>((o, k) => (o == null ? o : o[k]), scene);
  return !!(v && typeof v === 'object' && base in v);
}
function valueSet(sp: ReturnType<typeof spots>, lang: string, names: string[]) {
  return new Set(sp.flatMap((s) => numbers(s.text, lang, names).filter((t) => t.kind === 'digits').map((t) => t.value)));
}

/** Unique sources of the claims, in the order the video first uses them. Feeds the end card and the description. */
export function sourceList(sb: Storyboard, sheet: ClaimsSheetT) {
  const order = new Map(sb.scenes.map((s, i) => [s.id, i]));
  const ranked = [...sheet.claims].sort((a, b) => Math.min(...a.scenes.map((s) => order.get(s) ?? 1e9)) - Math.min(...b.scenes.map((s) => order.get(s) ?? 1e9)));
  const seen = new Map<string, {publisher: string; title: string; url: string; type: SourceT['type']; quote?: string; claims: string[]}>();
  for (const c of ranked) for (const s of c.sources) {
    const e = seen.get(s.url);
    if (e) { e.claims.push(c.id); e.quote ??= s.quote; } else seen.set(s.url, {publisher: s.publisher, title: s.title, url: s.url, type: s.type, ...(s.quote ? {quote: s.quote} : {}), claims: [c.id]});
  }
  return [...seen.values()];
}

/** Plain-text block for the YouTube description. */
export function descriptionText(sb: Storyboard, sheet: ClaimsSheetT) {
  return ['Sources', ...sourceList(sb, sheet).map((s, i) => `${i + 1}. ${s.publisher}, "${s.title}": ${s.url}`)].join('\n');
}

/** Read-aloud script from the storyboard (script gate: read it aloud, cut 20%). */
export function readAloud(sb: Storyboard, lang = sb.meta.base ?? 'en') {
  const base = sb.meta.base ?? 'en';
  let t = 0; const lines: string[] = [`# ${pick(sb.meta.title, lang, base)}`, ''];
  let section: string | undefined;
  for (const s of sb.scenes) {
    if (s.section && s.section !== section) { section = s.section; lines.push(`## ${section.replace(/_/g, ' ')}`, ''); }
    const mm = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    lines.push(`[${mm}] ${s.id} · ${s.component}`, speakable(pick(s.narration, lang, base)), '');
    t += sceneSeconds(s, lang, undefined, base).total;
  }
  const words = sb.scenes.reduce((n, s) => n + wordsOf(pick(s.narration, lang, base)).length, 0);
  lines.push(`— ${words} words, about ${Math.round(t)} s (estimate)`);
  return lines.join('\n');
}

/**
 * Fact check at the Write stage, before any storyboard exists: the claims sheet itself (sourced, https, fresh, not
 * WRONG/UNVERIFIED) and every number in the script traced to a claim (by value or phrase). Claim ids named in the
 * beat sheet must exist. The storyboard-level check (numbers per scene, on-screen data) runs later on Visuals.
 */
export function checkScript(script: string, beats: string, sheet: ClaimsSheetT | null, opts: {today?: string; rules?: Partial<FactCheckRules>; slug?: string} = {}): Issue[] {
  const R: FactCheckRules = {...DEFAULT_RULES, ...opts.rules};
  const today = opts.today ?? localToday();
  const out: Issue[] = []; const add = (i: Issue) => out.push(i);
  if (!sheet) { add({level: 'error', code: 'NO_CLAIMS_SHEET', message: `no claims sheet${opts.slug ? ` for "${opts.slug}"` : ''}: the Research step writes claims.json`}); return out; }
  const claims = sheet.claims;
  const names = sheet.names ?? [];
  // Prose only: skip headings, tables, quotes, fenced blocks; drop list numbering ("1. ").
  let fenced = false;
  const prose = script.split('\n').filter((l) => { if (/^\s*```/.test(l)) { fenced = !fenced; return false; } return !fenced && !/^\s*(#|\||>)/.test(l); })
    .map((l) => l.replace(/^\s*(\d+[.)]|[-*])\s+/, '')).join('\n');
  for (const tok of numbers(prose, 'en', names)) {
    if (tok.kind !== 'digits' && tok.kind !== 'magnitude') continue;
    if (tok.value < 10 && tok.kind === 'digits') continue; // counts and ordinals ("two problems", "step 3")
    const covered = claims.some((c) => (c.values ?? []).some((v) => (tok.kind === 'magnitude' ? inMagnitude(tok.value, v) : sameValue(tok.value, v)))
      || (c.phrases ?? []).some((p) => prose.toLowerCase().includes(p.toLowerCase())))
      || (sheet.exempt ?? []).some((e) => e.value != null && sameValue(tok.value, e.value));
    if (!covered) add({level: 'error', code: 'NUMBER_UNSOURCED', message: `"${tok.raw}" in the script matches no claim (add it to claims.json with a source, or cut it)`});
  }
  // Claim ids in the beat sheet's Claim column exist.
  // Beat sheets name a claim by its id or its short ref (C17, C4a).
  const ids = new Set(claims.flatMap((c) => [c.id, (c as {ref?: string}).ref].filter((x): x is string => !!x)));
  for (const row of beats.split('\n').filter((l) => /^\s*\|/.test(l))) {
    const cells = row.split('|').map((c) => c.trim());
    const last = cells[cells.length - 2] ?? '';
    for (const id of last.split(/[,\s]+/).filter((x) => /^[a-z][\w-]*$/i.test(x) && !/^(claim|none|n\/a|-)$/i.test(x))) if (!ids.has(id)) add({level: 'error', code: 'CLAIM_ID_UNKNOWN', claim: id, message: `beat sheet names claim "${id}", which is not in claims.json`});
  }
  for (const c of claims) {
    const at = {claim: c.id};
    if (!c.sources.length) add({...at, level: 'error', code: 'CLAIM_NO_SOURCE', message: 'claim has no source'});
    for (const s of c.sources) if (!s.url.startsWith('https://')) add({...at, level: 'error', code: 'SOURCE_NOT_HTTPS', message: `source is not https: ${s.url}`});
    const age = (Date.parse(today) - Date.parse(c.checked)) / 864e5;
    if (age < -1) add({...at, level: 'error', code: 'CHECKED_IN_FUTURE', message: `checked date ${c.checked} is after ${today}`});
    else if (age > R.maxSourceAgeDays) add({...at, level: 'warn', code: 'CHECK_STALE', message: `sources last checked ${c.checked}`});
    if (c.status === 'WRONG' || c.status === 'UNVERIFIED') add({...at, level: 'error', code: `STATUS_${c.status}`, message: c.status === 'WRONG' ? 'the source contradicts this claim; use the rewrite' : 'no acceptable source found; cut it'});
    if (c.confidence === 'low') add({...at, level: 'warn', code: 'LOW_CONFIDENCE', message: 'confidence is low'});
    if (c.sources.length && c.sources.every((s) => s.type === 'tertiary')) add({...at, level: 'warn', code: 'TERTIARY_ONLY', message: 'only tertiary sources'});
    if (MARKER.test(c.text)) add({...at, level: 'warn', code: 'MARKER_LEFT', message: 'claim text still has a placeholder'});
  }
  const low = speakable(prose).toLowerCase();
  for (const b of R.banned) if (low.includes(b.toLowerCase())) add({level: 'error', code: 'BANNED_WORD', message: `banned in the script: "${b}"`});
  return out;
}

/** Codes that mean the claims sheet (Research) needs work, not the script's wording. */
export const RESEARCH_CODES = new Set(['NO_CLAIMS_SHEET', 'CLAIM_NO_SOURCE', 'SOURCE_NOT_HTTPS', 'CHECKED_IN_FUTURE']);
