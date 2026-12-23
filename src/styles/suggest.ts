/**
 * The style suggester: reads a video's topic and shot lines, finds the content needs (NEEDS in intents.ts) with a small
 * keyword table, and ranks styles by the needs and `bestFor` words they declare. It proposes one base style for the
 * whole video and a few guest styles for single shots, kept inside the format's guest caps by the same checks
 * `vp explainer check` uses (guests.ts). English words only: Hindi or Telugu lines fall back to the English topic.
 * Browser-safe (no fs): the CLI and the studio server both call it.
 */
import type {Format, Style} from './spec';
import type {Intent, Need} from './intents';
import {guestProblems} from './guests';

/**
 * Words that point at each need. A word matches at the start of a word in the text, so "locat" finds location and
 * located; a phrase matches as written. Keep each list short: a few strong words beat many weak ones.
 */
export const NEED_WORDS: Record<Need, string[]> = {
  opener: ['welcome', 'in this video', 'today we'],
  chapter: ['chapter', 'part one', 'part two', 'next up'],
  'end-card': ['subscribe', 'thanks for watching', 'see you next', 'watch next'],
  place: ['where', 'earth', 'map', 'city', 'cities', 'country', 'countries', 'locat', 'coordinat', 'latitude', 'longitude', 'aerial', 'region', 'continent', 'island', 'desert', 'coast'],
  route: ['route', 'path', 'border', 'trade', 'shipping', 'strait', 'canal', 'pipeline', 'smuggl', 'migrat', 'invasion'],
  network: ['network', 'station', 'metro', 'subway', 'railway', 'grid', 'connect', 'lines', 'hub', 'nodes', 'internet', 'cable'],
  number: ['million', 'billion', 'trillion', 'percent', '%', 'how many', 'how much', 'number', 'cost', 'price', 'record'],
  trend: ['trend', 'grew', 'grow', 'rise', 'rising', 'fell', 'fall', 'decline', 'over time', 'per year', 'since', 'doubled', 'chart', 'curve', 'inflation'],
  compare: ['compare', 'versus', ' vs', 'than', 'bigger than', 'smaller than', 'difference', 'side by side', 'better', 'worse'],
  signal: ['wave', 'signal', 'frequenc', 'radio', 'sound', 'vibrat', 'oscillat', 'equation', 'math', 'fourier'],
  inside: ['inside', 'works', 'engine', 'parts', 'mechanism', 'gear', 'motor', 'turbine', 'machine', 'cutaway', 'made of', 'how does'],
  flow: ['flow', 'current', 'pump', 'pipe', 'air', 'fuel', 'coolant', 'circulat', 'stream', 'data', 'electricity'],
  spec: ['spec', 'feature', 'battery', 'chip', 'processor', 'camera', 'device', 'phone', 'laptop', 'product', 'model'],
  heat: ['heat', 'hot', 'thermal', 'temperature', 'infrared', 'insulat', 'energy loss', 'invisible', 'hidden'],
  scan: ['scan', '3d', 'lidar', 'laser', 'survey', 'point cloud', 'ruin', 'monument', 'temple', 'cave'],
  scale: ['how big', 'how small', 'size', 'scale', 'tiny', 'huge', 'giant', 'microscop', 'atom', 'galaxy', 'tall', 'height'],
  past: ['history', 'histor', 'century', 'ancient', 'empire', 'war', 'year ', 'founded', 'built in', 'king', 'dynasty', 'once'],
  document: ['photo', 'letter', 'archive', 'record', 'newspaper', 'document', 'evidence', 'file', 'diary', 'report'],
  discovery: ['discover', 'found', 'find', 'search', 'detect', 'mystery', 'clue', 'investigat', 'spy', 'secret'],
  screen: ['app', 'website', 'software', 'screen', 'browser', 'code', 'interface', 'click', 'online', 'ai'],
  journey: ['journey', 'trip', 'travel', 'expedition', 'voyage', 'road', 'across', 'mountain', 'trek'],
  world: ['world of', 'kingdom', 'village', 'game', 'fantasy', 'legend', 'myth', 'story world'],
  character: ['he ', 'she ', 'people', 'person', 'family', 'hero', 'villain', 'farmer', 'soldier', 'king', 'queen', 'child'],
  mood: ['feel', 'music', 'rhythm', 'calm', 'beautiful', 'quiet', 'emotion', 'dream', 'night', 'rain'],
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A keyword's pattern: starts at a word edge, may run on into a longer word ("locat" → "location"). */
const pattern = (w: string) => new RegExp(`${/^\w/.test(w) ? '(?<![\\p{L}\\p{N}])' : ''}${esc(w.trimEnd())}${w.endsWith(' ') ? '(?![\\p{L}\\p{N}])' : ''}`, 'iu');
const PATTERNS = Object.fromEntries(Object.entries(NEED_WORDS).map(([n, ws]) => [n, ws.map((w) => [w.trim(), pattern(w)] as const)])) as Record<Need, (readonly [string, RegExp])[]>;

export type NeedHit = {need: Need; score: number; words: string[]};

/** Content needs in a piece of plain text (a topic, a shot's line), strongest first. */
export const needsFor = (text: string): NeedHit[] => {
  const t = ` ${text.toLowerCase()} `;
  const out: NeedHit[] = [];
  for (const [need, pats] of Object.entries(PATTERNS) as [Need, (readonly [string, RegExp])[]][]) {
    const words = pats.filter(([, re]) => re.test(t)).map(([w]) => w);
    if (words.length) out.push({need, score: words.length, words});
  }
  return out.sort((a, b) => b.score - a.score || a.need.localeCompare(b.need));
};

const STOP = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'or', 'and', 'to', 'for', 'is', 'it', 'its', 'how', 'what', 'with', 'from', 'by', 'at', 'as', 'thing', 'things', 'one', 'two', 'few', 'that', 'this', 'where', 'when', 'which', 'who', 'why', 'are', 'was', 'were', 'has', 'have', 'into', 'out', 'about', 'their', 'they', 'you', 'your', 'our', 'step', 'steps']);
const contentWords = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !STOP.has(w)));
/** bestFor words that also appear in the text (a cheap second signal next to the needs). */
const bestForHits = (st: Style, text: string) => {
  const tw = contentWords(text);
  const hits = new Set<string>();
  for (const b of st.bestFor) for (const w of contentWords(b)) if (tw.has(w) || [...tw].some((x) => x.length > 4 && w.length > 4 && (x.startsWith(w.slice(0, 5)) || w.startsWith(x.slice(0, 5))))) hits.add(w);
  return [...hits];
};

const quote = (ws: string[]) => ws.slice(0, 3).map((w) => `"${w}"`).join(', ');

export type SuggestShot = {id: string; line: string; intent?: Intent};
export type BaseSuggestion = {id: string; score: number; why: string; /** the style's audit score (overall, 0-10) */ quality?: number; draft?: boolean};
/** How good each style is, by id: the auditor's overall score and status (`vp styles audit`). Callers that can read the
 *  style folders pass it; without it, the spec's own review score and declared status stand in. */
export type StyleQuality = Record<string, {score: number; status: 'draft' | 'ready'}>;
/** A style's quality for ranking: the audit when given, else its look review; a style marked draft, or with no review, is a draft. */
export const qualityOf = (st: Style, quality?: StyleQuality) => {
  const q = quality?.[st.id];
  if (q) return {score: q.score, draft: q.status === 'draft'};
  return {score: st.review?.score ?? 0, draft: st.status === 'draft' || !st.review};
};
/** Among styles that fit equally well, ready styles first, then the higher score: drafts are offered, never ahead of a ready style. */
const byQuality = (a: {draft: boolean; score: number}, b: {draft: boolean; score: number}) => Number(a.draft) - Number(b.draft) || b.score - a.score;
export type GuestSuggestion = {shot: string; style: string; need: Need; why: string};
export type Suggestions = {base: BaseSuggestion[]; guests: GuestSuggestion[]};

/**
 * Rank base styles for a video and propose guest styles per shot.
 * - Base: styles usable for a whole video, scored by the needs found in the topic (counted twice) and the shot lines,
 *   plus a little for bestFor words the topic shares.
 * - Guests: a shot whose line strongly needs something the base style does not declare gets the style that serves it
 *   best (scene styles; title styles also on the first, last and section shots). Runs are accepted strongest first
 *   while guestProblems stays clean (at most `max` guest styles, `share` of the runtime, runs of `minRun` s), with
 *   shot lengths estimated from the words and the format's pace.
 */
export const suggestStyles = (styles: Style[], input: {topic: string; shots?: SuggestShot[]; format?: Pick<Format, 'guests'> & Partial<Pick<Format, 'pace'>>; current?: string; quality?: StyleQuality; /** The channel's guest styles; empty or absent = any. */ guests?: string[]}): Suggestions => {
  const shots = input.shots ?? [];
  const weight = new Map<Need, {score: number; words: Set<string>}>();
  const add = (hits: NeedHit[], k: number) => { for (const h of hits) { const w = weight.get(h.need) ?? {score: 0, words: new Set()}; w.score += h.score * k; h.words.forEach((x) => w.words.add(x)); weight.set(h.need, w); } };
  add(needsFor(input.topic), 2);
  for (const sh of shots) add(needsFor(sh.line), shots.length > 8 ? 8 / shots.length : 1);
  const allText = [input.topic, ...shots.map((s) => s.line)].join(' ');

  const base: BaseSuggestion[] = styles.filter((s) => s.uses.includes('video')).map((st) => {
    const served = st.needs.filter((n) => weight.has(n)).sort((a, b) => weight.get(b)!.score - weight.get(a)!.score);
    const bf = bestForHits(st, input.topic);
    const score = Math.round((served.reduce((a, n) => a + weight.get(n)!.score, 0) + bf.length * 0.5 + (st.id === input.current ? 0.25 : 0)) * 100) / 100;
    const why = served.length
      ? served.slice(0, 2).map((n) => `${quote([...weight.get(n)!.words])} → ${n}`).join('; ')
      : bf.length ? `"${bf.slice(0, 2).join('", "')}" match what it is best for` : 'nothing in the topic points at it';
    const q = qualityOf(st, input.quality);
    return {id: st.id, score, why: served.length ? `${shots.length ? 'the topic and lines mention' : 'the topic mentions'} ${why}` : why, quality: q.score, draft: q.draft};
  }).sort((a, b) => b.score - a.score || byQuality({draft: a.draft, score: a.quality}, {draft: b.draft, score: b.quality}) || a.id.localeCompare(b.id));

  const baseId = input.current && styles.some((s) => s.id === input.current) ? input.current : base[0]?.score ? base[0].id : undefined;
  const baseStyle = styles.find((s) => s.id === baseId);
  const byId = new Map(styles.map((s) => [s.id, s]));

  // One candidate per shot: its strongest need the base style does not serve, and the style that serves it best.
  type Cand = GuestSuggestion & {strength: number; title: boolean};
  const cands: (Cand | undefined)[] = shots.map((sh, i) => {
    const titleNeed: Need | undefined = i === 0 && shots.length > 1 ? 'opener' : i === shots.length - 1 && shots.length > 1 ? 'end-card' : sh.intent === 'section' ? 'chapter' : undefined;
    const hits = needsFor(sh.line).filter((h) => !baseStyle?.needs.includes(h.need));
    const options: Cand[] = [];
    for (const st of styles) {
      if (st.id === baseId || (input.guests?.length && !input.guests.includes(st.id))) continue;
      const asScene = st.uses.includes('scene') && st.bridges.length > 0;
      const asTitle = !!titleNeed && st.uses.includes('title');
      if (asTitle && st.needs.includes(titleNeed!)) options.push({shot: sh.id, style: st.id, need: titleNeed!, strength: 2 + st.needs.length ** -1, title: true, why: `the ${titleNeed === 'opener' ? 'first' : titleNeed === 'end-card' ? 'last' : 'section'} shot → ${titleNeed}`});
      if (!asScene) continue;
      for (const h of hits) {
        const rank = st.needs.indexOf(h.need);
        if (rank < 0) continue;
        const bf = bestForHits(st, sh.line).length;
        // a need first on the style's list, more matching words and shared bestFor words make it stronger
        options.push({shot: sh.id, style: st.id, need: h.need, strength: h.score + 1 / (rank + 1) + bf * 0.5, title: false, why: `the line mentions ${quote(h.words)} → ${h.need}`});
      }
    }
    const q = (id: string) => qualityOf(byId.get(id)!, input.quality);
    const best = options.sort((a, b) => b.strength - a.strength || byQuality(q(a.style), q(b.style)) || a.style.localeCompare(b.style))[0];
    // a single weak word is not enough to leave the base style
    return best && (best.title || best.strength >= 2) ? best : undefined;
  });

  // Group neighbouring shots that want the same guest into runs, then accept runs strongest first within the caps.
  const wps = ((input.format?.pace?.wpm?.[0] ?? 150) + (input.format?.pace?.wpm?.[1] ?? 150)) / 2 / 60;
  const times = new Map<string, readonly [number, number]>();
  let t = 0;
  for (const sh of shots) { const d = Math.max(1.5, sh.line.split(/\s+/).filter(Boolean).length / wps); times.set(sh.id, [t, t + d]); t += d; }
  const runs: Cand[][] = [];
  cands.forEach((c, i) => {
    const last = runs[runs.length - 1];
    if (c && last && last[last.length - 1].style === c.style && cands[i - 1] === last[last.length - 1]) last.push(c);
    else if (c) runs.push([c]);
  });
  const strength = (r: Cand[]) => r.reduce((a, c) => a + c.strength, 0);
  runs.sort((a, b) => strength(b) - strength(a));
  const accepted = new Map<string, string>();
  const rules = input.format?.guests ?? {max: 3, share: 0.3, minRun: 4};
  for (const r of runs) {
    const trial = new Map(accepted);
    r.forEach((c) => trial.set(c.shot, c.style));
    const g = guestProblems({shots: shots.map((s) => ({id: s.id, intent: s.intent, style: trial.get(s.id)})), base: baseId ?? '', styles: byId, format: {guests: rules}, times});
    // A proposal keeps to the format's advice; going past it is the owner's call.
    if (!g.problems.length && !g.advice.length) r.forEach((c) => accepted.set(c.shot, c.style));
  }
  const guests = cands.filter((c): c is Cand => !!c && accepted.get(c.shot) === c.style).map(({shot, style, need, why}) => ({shot, style, need, why}));
  return {base, guests};
};

/** The suggestions as plain lines, for the CLI. */
export const suggestionLines = (styles: Style[], s: Suggestions, top = 5): string[] => {
  const title = (id: string) => styles.find((x) => x.id === id)?.title ?? id;
  const out = ['Base style (the whole video):'];
  const shown = s.base.filter((b) => b.score > 0).slice(0, top);
  if (!shown.length) out.push('  nothing in the topic points at one style: any base style fits; look at them in the studio, Styles');
  const tag = (b: BaseSuggestion) => b.quality ? `; scores ${b.quality.toFixed(1)}${b.draft ? ', draft' : ''}` : b.draft ? '; draft' : '';
  shown.forEach((b, i) => out.push(`  ${i + 1}. ${b.id.padEnd(16)} ${title(b.id)} (fit ${b.score}${tag(b)}): ${b.why}`));
  if (shown.some((b) => b.draft)) out.push('  A draft has not passed the ready bar yet (look review 8 or more, current, and a demo film that spends its signatures): prefer a ready style that fits as well, and say when an option is a draft.');
  out.push('', 'Guest scenes (one shot in another style):');
  if (!s.guests.length) out.push('  none: the base style covers every shot, or the format\'s guest caps leave no room');
  for (const g of s.guests) out.push(`  shot ${g.shot.padEnd(6)} → ${g.style.padEnd(16)} ${g.why}`);
  return out;
};

/**
 * For a topic with no shots yet (the studio gallery's "What's your video about?"): styles that could carry a part of
 * it as guest scenes, one per need the topic shows that the base style does not serve.
 */
export const topicGuests = (styles: Style[], topic: string, base?: string): {id: string; need: Need; why: string}[] => {
  const b = styles.find((s) => s.id === base);
  const out: {id: string; need: Need; why: string}[] = [];
  for (const h of needsFor(topic)) {
    if (b?.needs.includes(h.need)) continue;
    const st = styles.filter((s) => s.id !== base && (s.uses.includes('scene') || s.uses.includes('title')) && s.needs.includes(h.need))
      .sort((x, y) => x.needs.indexOf(h.need) - y.needs.indexOf(h.need) || x.id.localeCompare(y.id))[0];
    if (st && !out.some((o) => o.id === st.id)) out.push({id: st.id, need: h.need, why: `the topic mentions ${quote(h.words)} → ${h.need}`});
  }
  // every video has a first few seconds: a title style for the opener, if the library has one
  const opener = styles.filter((s) => s.id !== base && s.uses.includes('title') && s.needs.includes('opener')).sort((x, y) => x.needs.indexOf('opener') - y.needs.indexOf('opener') || x.id.localeCompare(y.id))[0];
  const list = out.slice(0, 3);
  if (opener && !list.some((o) => o.id === opener.id)) list.push({id: opener.id, need: 'opener', why: 'every video opens: a title style for the first seconds → opener'});
  return list;
};
