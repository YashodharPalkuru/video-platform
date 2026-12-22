/**
 * The style auditor: scores a platform style (templates/styles/<id>/) from 0 to 10 and says, in plain words, what to
 * change to raise the score. Two parts:
 *
 *   LOOK (LOOK_SHARE = 70% of the overall): style.json `review`. Claude scores frames of the current kit by eye per
 *   area (finish, hero, composition, type, colour, motion), next to a reference when there is one (skills/video-style
 *   AUDIT). A complete spec can still draw a demo, not a finished video, so the look carries most of the score.
 *
 *   FILES (the other 30%): eight categories, each scored 0-10 from the findings in it, then weighted.
 *     structure (60, the fields are there and keep the rules; alone it tops out near 6, with proof clips near 7.5)
 *       completeness    15  fonts for Latin, Devanagari and Telugu, a palette, 4+ variations, 2-4 signatures, bridges
 *                           when it can be a guest, the standard style.md sections, no TODO left
 *       camera          10  all 10 intents answered, at least 4 different moves, hits only on a punchline, a section or
 *                           a reveal, still frames for count and compare, feel notes with holds and speed
 *       standard        10  our visual standard: labels >= 40 px, meaningful lines 8-12 px (never under 6, hairlines
 *                           included), one accent with one meaning, nothing off screen, key readings held >= 1.5 s,
 *                           maxSpeed within 0.05-0.3
 *       distinctness     5  needs, bestFor and essence words compared with the nearest other style
 *       discoverability 10  a gallery family, 2+ bestFor lines, 2+ needs, a summary that starts with what it is for
 *       licence         10  only our own words and code: no outside library, film, artist or creator names
 *     proof           15  a preview and poster on disk, a clip per library scene, every signature shown by a clip or
 *                         by a demo film's shot list (spec vs proof), and a longer demo film
 *     depth           25  the spec is precise enough to direct from: camera answers that say what the move expresses
 *                         and give a number or limit, signatures written as timed recipes, pitfalls that name the
 *                         failure and the fix, motion notes with numbers, sound that says what lands on what and how
 *                         loud, text sizes per role, a role for every colour, and what the style is not
 *   A complete but shallow spec (every field there, no depth, no demo film) scores well under 8 on files.
 *
 *   OVERALL = 0.7 x look + 0.3 x files, and complete files lift the look by 1 point at most. A style nobody has looked
 *   at scores UNREVIEWED_CAP at most; one with TODO left, UNFINISHED_CAP at most.
 *
 *   HONESTY: a look review older than the latest change to the style's frames (previews, demo film, poster, kit) is
 *   flagged "re-review" (the score is from frames that are gone). A style is READY only with a look review of
 *   READY_SCORE or more that is current, a built demo film whose shot list spends every signature, and no TODO;
 *   otherwise it is a draft, whatever style.json `status` says. Every fix carries its gain: how much the overall
 *   score rises when it alone is done; the fix list is ordered by it (prerequisites, like a missing or stale review,
 *   first).
 *
 * Browser-safe: no fs; the caller passes the files (src/styles/library.ts auditInput reads them on Node).
 */
import {HIT_MOVES, INTENT_IDS, type Intent, type Move} from './intents';
import type {Style} from './spec';

export type AuditInput = {
  spec: Style;
  /** style.md text ('' when missing). */
  md: string;
  /** Files inside the style's folder, relative paths with '/' (previews/x.mp4, poster.jpg, kit/kit.tsx). */
  files: string[];
  /** The style's own code (kit/ and project/src text), joined; '' when it has none. */
  code?: string;
  /** Day (YYYY-MM-DD) of the latest change to what the look review scored: previews/, demo/, film/, kit/, the
   *  poster. library.ts auditInput reads it from git (or file times for uncommitted changes). */
  changed?: string;
};
export type CategoryId = 'look' | 'completeness' | 'camera' | 'standard' | 'proof' | 'depth' | 'distinctness' | 'discoverability' | 'licence';
/** One fix: what to change, and how much the overall score rises when it alone is done (gain, in score points).
 *  `first`: a prerequisite (record or redo the look review) that leads the list whatever its gain. */
export type AuditFix = {fix: string; gain: number; first?: boolean};
/** fixes = items' text, biggest gain first. */
export type AuditCategory = {id: CategoryId; title: string; weight: number; score: number; fixes: string[]; items: AuditFix[]};
/** score = the overall; files = the file categories alone; look = the reviewed look (undefined: nobody has looked).
 *  status = what the style honestly is (ready only when notReady is empty); declared = style.json `status`;
 *  stale = the review predates the latest change to the frames. */
export type StyleAudit = {id: string; score: number; files: number; look?: number; categories: AuditCategory[]; nearest?: {id: string; similarity: number};
  status: 'draft' | 'ready'; declared?: 'draft' | 'ready'; notReady: string[]; stale?: {review: string; changed: string}};

export const AUDIT_WEIGHTS: Record<CategoryId, {weight: number; title: string}> = {
  look: {weight: 0, title: 'Finished look'},
  completeness: {weight: 15, title: 'Completeness'},
  camera: {weight: 10, title: 'Camera and feel'},
  standard: {weight: 10, title: 'Visual standard'},
  proof: {weight: 15, title: 'Proof'},
  depth: {weight: 25, title: 'Depth'},
  distinctness: {weight: 5, title: 'Distinctness'},
  discoverability: {weight: 10, title: 'Discoverability'},
  licence: {weight: 10, title: 'Licence hygiene'},
};

/** Our visual standard, in numbers. */
export const STANDARD = {labelPx: 40, lineMin: 6, lineGood: 8, maxSpeed: [0.05, 0.3] as const, holdS: 1.5, signatures: [2, 4] as const, variation: 4};

/** Names that are someone else's (studios, films, artists, channels): a style describes the technique, never whose it is. */
const OUTSIDE_NAMES = ['Saul Bass', 'Wes Anderson', 'Ghibli', 'Miyazaki', 'Pixar', 'Disney', 'Hergé', 'Herge', 'Tintin', 'Moebius', 'James Bond', '007', 'Blade Runner', 'Tron',
  'Akira', 'Kurosawa', 'Kubrick', 'Nolan', 'Villeneuve', 'Fincher', 'Tarantino', 'Spider-Verse', 'Arcane', 'Mad Max', 'Star Wars', 'Marvel', 'Matrix', 'Hokusai', 'Van Gogh',
  'Monet', 'Banksy', 'Kurzgesagt', 'Vox', 'Johnny Harris', 'Veritasium', '3Blue1Brown', 'Wendover', 'Kings and Generals', 'Polymatter', 'RealLifeLore', 'Fireship',
  'National Geographic', 'Netflix', 'HBO'];
// Imagery providers (Google, Mapbox, Maxar...) are not on the list: a style names them on purpose, to say never to use them.
const OUTSIDE = new RegExp(`(?<![\\p{L}\\p{N}])(${OUTSIDE_NAMES.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}])`, 'gu');
const LIBRARY_NAME = /(?<![\p{L}])lemo(?![\p{L}])|lemo-?opuscar|opuscar/iu;
const BORROWED_CODE = /adapted from|mit license|copyright \(c\)|ported from/i;
const HOMAGE = /\b(inspired by|in the style of|homage to|à la|after the films? of)\b/i;

const MD_SECTIONS: [RegExp, string][] = [
  [/^## Order/m, '## Order (the steps a video in this style takes)'],
  [/^## The look/m, '## The look (ground, ink, type, the accent and what it means)'],
  [/^## Motion/m, '## Motion (how moves feel, holds, what never moves)'],
  [/^## Hard rules/m, '## Hard rules (the standard numbers this style keeps)'],
  [/^## Pitfalls/m, '## Pitfalls (what goes wrong and the fix)'],
];
/** The look review a style needs to ship as ready (and the default `vp styles audit --gate`). */
export const READY_SCORE = 8;
/** The look's share of the overall score, and the most a style nobody has looked at can score. */
export const LOOK_SHARE = 0.7;
export const UNREVIEWED_CAP = 6;
const LOOK_AREAS: Record<string, string> = {finish: 'finish (grain, light, depth)', hero: 'hero objects', composition: 'composition', type: 'type', colour: 'colour', motion: 'motion'};
/** The most an unfinished style (TODO left in style.json or style.md) can score. */
export const UNFINISHED_CAP = 6;
const QUIET: Record<string, Move[]> = {count: ['locked', 'drift'], compare: ['locked', 'drift', 'pan'], breath: ['drift', 'locked', 'pull']};
const HIT_OK: Intent[] = ['punchline', 'section', 'reveal'];

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const STOP = new Set('a an the of in on or and to for is it its how what with from by at as one two that this where when which who why are was were has have into out about their they you your our every each not no never only'.split(' '));
const contentWords = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ing|es|s)$/, '')));
const jaccard = <T>(a: Set<T>, b: Set<T>) => { if (!a.size && !b.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n); };
const r1 = (n: number) => Math.round(n * 10) / 10;

/** All prose in a style.json (camera hows, transitions, pitfalls...), for the number and name scans. */
const jsonText = (s: Style) => JSON.stringify({...s, palette: undefined, fonts: undefined, preview: undefined, library: undefined, review: undefined, status: undefined});
/** A pitfall's fix only: the part after "failure:" (or —, →, ;, " - ", "instead"). The failure clause quotes what goes
 *  wrong ("labels at 20-30 px"), which is not a size the style sets. */
export const pitfallFix = (p: string) => { const m = /[:—→;]|\s[-–]\s|\binstead\b/.exec(p); return m ? p.slice(m.index + m[0].length) : ''; };
/** Spec prose for the size and hold scans: style.json and style.md with every pitfall cut down to its fix. */
const mdRules = (md: string) => md.split(/^(?=## )/m).map((sec) => (/^## pitfalls?/i.test(sec)
  ? sec.split('\n').map((l) => (/^\s*[-*]/.test(l) ? `- ${pitfallFix(l.replace(/^\s*[-*]\s*/, ''))}` : l)).join('\n') : sec)).join('');
const ruleText = (s: Style, md: string) => `${JSON.stringify({...JSON.parse(jsonText(s)), pitfalls: s.pitfalls.map(pitfallFix)})}\n${mdRules(md)}`;

/** How alike two styles are, 0-1: shared needs (40%), bestFor words (30%) and essence words (30%). */
export const similarity = (a: Style, b: Style) =>
  0.4 * jaccard(new Set(a.needs), new Set(b.needs)) + 0.3 * jaccard(contentWords(a.bestFor.join(' ')), contentWords(b.bestFor.join(' '))) + 0.3 * jaccard(contentWords(a.essence), contentWords(b.essence));

/** cost: points the category loses; todo: this finding is the TODO left (doing it also lifts the unfinished cap). */
type Finding = {cost: number; fix: string; todo?: boolean};
type Scored = {cat: AuditCategory; findings: Finding[]};
const catScore = (f: Finding[]) => r1(Math.max(0, 10 - f.reduce((t, x) => t + x.cost, 0)));
const cat = (id: CategoryId, f: Finding[]): Scored => {
  const findings = [...f].sort((a, b) => b.cost - a.cost);
  return {findings, cat: {id, title: AUDIT_WEIGHTS[id].title, weight: AUDIT_WEIGHTS[id].weight, score: catScore(findings), fixes: findings.map((x) => x.fix), items: []}};
};

function completeness({spec: s, md}: AuditInput): Finding[] {
  const f: Finding[] = [];
  if (!s.fonts) f.push({cost: 3, fix: 'Add fonts: a display and a text face for latin, devanagari and telugu (Noto Sans Devanagari and Noto Sans Telugu are the Indic defaults).'});
  else for (const k of ['display', 'text'] as const) for (const sc of ['latin', 'devanagari', 'telugu']) if (!s.fonts[k][sc]) f.push({cost: 1, fix: `Add a ${k} font for ${sc} (fonts.${k}.${sc}).`});
  const pal = Object.keys(s.palette ?? {});
  if (!pal.length) f.push({cost: 3, fix: 'Add a palette: at least 4 named colours (ground, ink, a second colour, the accent) as #rrggbb.'});
  else if (pal.length < 4) f.push({cost: 1, fix: `The palette has ${pal.length} colour${pal.length > 1 ? 's' : ''}: name at least 4 (ground, ink, a second colour, the accent).`});
  if (s.variation.length < STANDARD.variation) f.push({cost: 2, fix: `List at least ${STANDARD.variation} things that change from video to video (variation has ${s.variation.length}).`});
  if (s.signatures.length < STANDARD.signatures[0]) f.push({cost: s.signatures.length ? 2 : 3, fix: `Add signature moments: ${STANDARD.signatures[0]}-${STANDARD.signatures[1]} ready-made scenes, each with the content it fits (has ${s.signatures.length}).`});
  if (s.signatures.length > STANDARD.signatures[1]) f.push({cost: 0.5, fix: `Keep ${STANDARD.signatures[0]}-${STANDARD.signatures[1]} signatures (has ${s.signatures.length}): drop the weakest so each one is a real reason to pick the style.`});
  for (const x of s.signatures) if (words(x.fits) < 3) f.push({cost: 0.5, fix: `Signature ${x.id}: say what content it fits in a few plain words ("a spike nobody expected"), not "${x.fits}".`});
  if (s.uses.includes('scene') && !s.bridges.length) f.push({cost: 3, fix: 'It can be a guest scene but has no bridges: add how it enters and leaves another style\'s video (one bridge in, one out, made from this medium).'});
  if (s.transitions.length < 2) f.push({cost: 1, fix: 'Add a second transition of the medium\'s own (a page turn, a lamp flare): one transition for every cut repeats fast.'});
  if (s.pitfalls.length < 3) f.push({cost: 1, fix: `List at least 3 pitfalls with their fix (has ${s.pitfalls.length}).`});
  if (!s.sound.ambience) f.push({cost: 0.5, fix: 'Say the ambience under the voice (sound.ambience): room tone, wind, hum, or real silence before key moments.'});
  if (words(s.essence) < 8) f.push({cost: 1, fix: 'Write the essence as one full sentence (the picture, the medium, what every move means): it is too short to tell this style from another.'});
  if (!md.trim()) f.push({cost: 3, fix: 'Write style.md: how Claude makes a video in this style (order, look, motion, hard rules, pitfalls).'});
  else {
    for (const [re, name] of MD_SECTIONS) if (!re.test(md)) f.push({cost: 0.5, fix: `Add the section ${name} to style.md.`});
    if (s.uses.includes('scene') && !/^## As a guest/m.test(md)) f.push({cost: 0.5, fix: 'Add "## As a guest scene" to style.md: what it is for inside another style\'s video and how it comes in and goes out.'});
  }
  const todo = (jsonText(s).match(/TODO/g)?.length ?? 0) + (md.match(/TODO/g)?.length ?? 0);
  if (todo) f.push({todo: true, cost: Math.min(6, 1 + todo * 0.25), fix: `Finish the ${todo} TODO part${todo > 1 ? 's' : ''} in style.json and style.md (an unfinished style scores ${UNFINISHED_CAP} at most).`});
  return f;
}

function camera({spec: s}: AuditInput): Finding[] {
  const f: Finding[] = [];
  for (const i of INTENT_IDS.filter((x) => !s.camera[x])) f.push({cost: 1.5, fix: `Answer the intent "${i}" in camera: one move and how it looks in this medium.`});
  const answers = INTENT_IDS.filter((i) => s.camera[i]).map((i) => [i, s.camera[i]] as const);
  const thin = answers.filter(([, c]) => words(c.how) < 6);
  if (thin.length) f.push({cost: Math.min(2, thin.length * 0.5), fix: `Say how the move looks in this medium for ${thin.map(([i]) => i).join(', ')} (a sentence, not a word).`});
  const moves = new Set(answers.map(([, c]) => c.move));
  if (answers.length && moves.size < 4) f.push({cost: 2, fix: `Use at least 4 different moves across the intents (uses ${[...moves].join(', ')}): the same move everywhere makes every shot feel alike.`});
  else if (answers.length && moves.size < 5) f.push({cost: 0.5, fix: `Only ${moves.size} different moves: one more (a tilt for rise and fall, a pan for cause) adds range.`});
  const hits = answers.filter(([, c]) => (HIT_MOVES as string[]).includes(c.move));
  for (const [i, c] of hits) if (!HIT_OK.includes(i)) f.push({cost: 1, fix: `"${i}" uses a ${c.move}: keep whips and crashes for the punchline, a section change or a reveal; give ${i} a calm move.`});
  if (hits.length > 2) f.push({cost: 1, fix: `${hits.length} intents use a hit move (${hits.map(([i]) => i).join(', ')}): at most 2, or the hits stop landing.`});
  for (const [i, ok] of Object.entries(QUIET)) {
    const c = s.camera[i as Intent];
    if (c && !ok.includes(c.move as Move)) f.push({cost: 1, fix: `"${i}" uses a ${c.move}: ${i === 'count' ? 'counting needs a still frame' : i === 'compare' ? 'both sides must hold still so the difference reads' : 'a breath is quiet'}; use ${ok.join(' or ')}.`});
  }
  if (s.feel.hold !== undefined && s.feel.hold < STANDARD.holdS) f.push({cost: 1.5, fix: `feel.hold is ${s.feel.hold} s: a key reading holds at least ${STANDARD.holdS} s.`});
  const notes = s.feel.notes ?? '';
  if (!notes.trim()) f.push({cost: 2, fix: 'Write feel.notes: how moves start and settle, what sets the tempo, and what is never allowed to move fast (and set feel.hold, at least 1.5 s).'});
  else {
    if (s.feel.hold === undefined && !/hold|held|settle|rest|pause|dwell|lock/i.test(notes)) f.push({cost: 1, fix: 'Set feel.hold: how long a key reading or lock-on holds (at least 1.5 s) before the next move.'});
    if (!/speed|fast|slow|rate|tempo|beat|per second|quick|calm|even|steady/i.test(notes)) f.push({cost: 0.5, fix: 'feel.notes says nothing about speed: say how fast moves run and what sets the tempo.'});
  }
  return f;
}

type PxHit = {value: number; context: string};
/** "<n> px" in prose with the words before it; a range takes its smaller end. Mentions of a limit ("at least 40 px",
 *  "under 40 px" in a pitfall) are rules, not sizes, and are skipped. */
export const pxHits = (text: string): PxHit[] => {
  const out: PxHit[] = [];
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)(?:\s*[–-]\s*\d+(?:\.\d+)?)?\s*px\b/g)) {
    const before = text.slice(Math.max(0, (m.index ?? 0) - 50), m.index);
    const near = before.slice(-22).toLowerCase();
    if (/under|below|less than|smaller than|never|at least|≥|>=|minimum|\bmin\b|no smaller|or more|above|over|thinner than|from \d/.test(near)) continue;
    out.push({value: Number(m[1]), context: `${before.split(/[.;:,\n"]/).pop()!.replace(/\(\s*$/, '').trim()} ${m[0]}`.trim()});
  }
  return out;
};
const TEXTY = /label|text|type|font|caption|tick|note|title|letter|word|subtitle|number|digit|headline|handwrit/;
const LINEY = /line|stroke|trace|outline|rule|border|leader|arrow|edge/;
const NOT_MEANING = /grid|texture|grain|shadow|blur|fibre|fiber|scan ?line|halftone|noise|glow|dot/;

/** The palette colours marked as the accent: a key with "accent" in it, else a colour-role line in style.md that names
 *  a palette key or its hex and calls it the accent ("- red (#c8372d) is the accent: a stop on the journey"). */
export const accentKeys = (s: Style, md: string): string[] => {
  const pal = Object.entries(s.palette ?? {});
  const keyed = pal.filter(([k]) => /accent/i.test(k)).map(([k]) => k);
  if (keyed.length) return keyed;
  const lines = md.split(/[.;\n]/).filter((l) => /\baccent\b/i.test(l));
  return pal.filter(([k, hex]) => lines.some((l) => l.toLowerCase().includes(hex.toLowerCase()) || new RegExp(`(^|[^\\p{L}])${k.replace(/[-_]/g, '[-_ ]')}([^\\p{L}]|$)`, 'iu').test(l))).map(([k]) => k);
};

function standard({spec: s, md}: AuditInput): Finding[] {
  const f: Finding[] = [];
  const text = ruleText(s, md);
  for (const h of pxHits(text)) {
    const ctx = h.context.toLowerCase().replace(/[\d.]+(\s*[–-]\s*[\d.]+)?\s*px$/, '');
    if (/credit/.test(ctx)) continue;
    if (TEXTY.test(ctx) && !LINEY.test(ctx.slice(-15)) && h.value < STANDARD.labelPx) f.push({cost: 2, fix: `"${h.context}": labels and on-screen text are at least ${STANDARD.labelPx} px (only credits may be smaller); raise it.`});
    else if (LINEY.test(ctx) && !NOT_MEANING.test(ctx)) {
      if (h.value < STANDARD.lineMin) f.push({cost: 1.5, fix: `"${h.context}": a line that carries meaning is never under ${STANDARD.lineMin} px (aim for ${STANDARD.lineGood}-12 px); thicken it, or say it is texture.`});
      else if (h.value < STANDARD.lineGood) f.push({cost: 0.5, fix: `"${h.context}": meaningful lines read best at ${STANDARD.lineGood}-12 px on a phone.`});
    }
  }
  if (!new RegExp(`${STANDARD.labelPx}\\s*px`).test(text)) f.push({cost: 1, fix: `Say the label minimum in style.md's hard rules: labels at least ${STANDARD.labelPx} px, nothing off screen.`});
  const accents = accentKeys(s, md);
  if (accents.length > 1) f.push({cost: 1.5, fix: `${accents.length} accent colours (${accents.join(', ')}): keep one accent with one meaning.`});
  else if (!accents.length) f.push({cost: /accent/i.test(text) ? 0.75 : 1.5, fix: 'Mark which palette colour is the accent (a palette key "accent", or a colour-role line in "The look": "red (#c8372d) is the accent: <its one meaning>"); nothing else uses it.'});
  else if (!/one meaning|means one thing|means only|one accent|single accent|accent (is|means|marks|only)/i.test(md)) f.push({cost: 0.5, fix: 'Say in style.md what the accent means, and that it means only that (one accent, one meaning).'});
  const sp = s.feel.maxSpeed;
  if (sp > STANDARD.maxSpeed[1]) f.push({cost: /fast|cut|snap|punch/i.test(s.feel.notes ?? '') ? 0.75 : 1.5, fix: `feel.maxSpeed ${sp} is above the standard's ${STANDARD.maxSpeed[1]} of the frame per second: lower it, or say in feel.notes why this style runs fast and what still holds still.`});
  if (sp < STANDARD.maxSpeed[0]) f.push({cost: 0.5, fix: `feel.maxSpeed ${sp} is so slow a move may not read: ${STANDARD.maxSpeed[0]} or more.`});
  if (!/off[ -]screen|inside the frame|in frame|safe area|off the frame|out of frame/i.test(text)) f.push({cost: 0.5, fix: 'Add the rule "nothing off screen" (labels, heroes and their leaders stay inside the frame) to style.md\'s hard rules.'});
  if (s.feel.minLine !== undefined && s.feel.minLine < STANDARD.lineMin) f.push({cost: 1.5, fix: `feel.minLine is ${s.feel.minLine} px: a line that carries meaning is never under ${STANDARD.lineMin} px (aim for ${STANDARD.lineGood}-12).`});
  if (!s.feel.zoom && !/even rate|constant (rate|speed)|steady|log(arithmic)? (rate|zoom|scale)|even speed|one continuous/i.test(text)) f.push({cost: 0.5, fix: 'Set feel.zoom (log-even for dives across scales, eased for one push or pull) and say in Motion that moves run continuously at an even rate, with no stop-start.'});
  for (const m of text.matchAll(/hold[^.;\n]{0,30}?(\d+(?:\.\d+)?)\s*s\b/gi)) {
    // "nothing holds still more than 1 s" is a cap on stillness, not a short hold.
    if (Number(m[1]) < STANDARD.holdS && !/at least|min|over|beyond|longer|more than|at most|no more|max|nothing|never|still for/i.test(m[0])) f.push({cost: 1, fix: `"${m[0].trim()}": a key reading holds at least ${STANDARD.holdS} s.`});
  }
  return f;
}

/** A style.md section's text, from its "## <name>" heading to the next "## " ('' when missing). */
export const mdSection = (md: string, name: RegExp) => {
  const m = new RegExp(`^## (?:${name.source})[^\n]*\n`, 'im').exec(md);
  if (!m) return '';
  const rest = md.slice(m.index + m[0].length);
  const end = rest.search(/^## /m);
  return end < 0 ? rest : rest.slice(0, end);
};
const GENERIC_ID = new Set(['scene', 'shot', 'the', 'view', 'story', 'style', 'loop']);
const idWords = (id: string) => id.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !GENERIC_ID.has(w)).map((w) => w.replace(/(ing|es|s)$/, ''));
const DEMO_SECTION = /demo film|demo|proof film/;
/** A demo film: a render or its source under demo/ or film/, or a "## Demo film" section with the shot list. */
const DEMO_FILE = (f: string) => /^(demo|film)\/.+\.(mp4|mov|webm)$/i.test(f) || /^(demo|film)[^/]*\.(mp4|mov|webm)$/i.test(f);
/** A demo film exists: rendered (a clip under demo/ or film/), or at least written ("## Demo film" with a shot list).
 *  Only a rendered one proves anything (demoFilm().built); a written one is a plan. */
export const hasDemoFilm = (files: string[], md: string) => files.some(DEMO_FILE) || mdSection(md, DEMO_SECTION).trim().length > 200;

const TIME = /\b\d+(?:\.\d+)?\s*(?:[–-]\s*\d+(?:\.\d+)?\s*)?(?:s|sec|seconds?)\b|\b\d+:\d{2}\b/i;
const PLACEHOLDER = /placeholder|grey box|gray box|stand-in box|dummy|lorem ipsum|generic (?:shape|box|object)/i;
export type DemoFilm = {
  /** A render on disk: demo/*.mp4 (or film/, or demo*.mp4 in the folder). */
  built: boolean;
  /** Lines of "## Demo film" that carry a time: the shot list. */
  shots: number;
  /** Signatures the shot list names on a timed line, and the ones it misses. */
  covered: string[]; missing: string[];
  /** The film's length in seconds as the section says it (the largest time), if any. */
  seconds?: number;
  /** The section says the hero is a placeholder. */
  placeholder: boolean;
};
/** The demo film: is it built, does its shot list (times on each line) spend every signature, how long is it. */
export const demoFilm = ({spec: s, files, md}: AuditInput): DemoFilm => {
  const sec = mdSection(md, DEMO_SECTION);
  const lines = sec.toLowerCase().split(/[;\n]/).filter((l) => TIME.test(l));
  const named = (id: string) => { const w = idWords(id); return w.length > 0 && lines.some((l) => w.every((t) => l.includes(t))); };
  const covered = s.signatures.filter((x) => named(x.id)).map((x) => x.id);
  const times = [...sec.matchAll(/(\d+(?:\.\d+)?)\s*(?:s|sec|seconds?)\b/gi)].map((m) => Number(m[1])).filter((n) => n <= 600);
  return {
    built: files.some(DEMO_FILE),
    shots: sec.split('\n').filter((l) => TIME.test(l)).length,
    covered, missing: s.signatures.filter((x) => !covered.includes(x.id)).map((x) => x.id),
    ...(times.length ? {seconds: Math.max(...times)} : {}),
    placeholder: PLACEHOLDER.test(sec),
  };
};

/** Signatures nothing rendered shows: a clip proves a signature when their ids share a word ("dive" in
 *  "imagery-dive"); a demo film proves it when the film is rendered and one timed shot of its shot list names the
 *  signature AND the library scene that shot plays (a scene with a rendered clip). Naming a signature elsewhere in
 *  the section ("still to film: the other three signatures") or on a shot that plays no real scene proves nothing.
 *  A shot list with nothing rendered proves nothing (plannedSignatures: partial credit only). */
export const unprovenSignatures = (input: AuditInput): string[] => {
  const {spec: s, files, md} = input;
  const has = (p: string) => files.includes(p);
  const clips = s.library ? s.library.scenes.filter((sc) => has(`previews/${sc}.mp4`)) : files.filter((f) => /^previews\/.+\.mp4$/.test(f)).map((f) => f.slice(9, -4));
  const clipWords = new Set(clips.flatMap(idWords));
  const shots = files.some(DEMO_FILE) ? mdSection(md, DEMO_SECTION).toLowerCase().split(/\n/).filter((l) => TIME.test(l)) : [];
  // A style with a library proves a signature only on a shot that plays one of its scenes; one without draws its film
  // some other way, so the timed shot alone counts.
  const playsScene = (l: string) => !s.library || clips.some((sc) => l.includes(sc.toLowerCase()));
  return s.signatures.filter((x) => {
    const w = idWords(x.id);
    if (w.some((t) => clipWords.has(t))) return false;
    return !(w.length && shots.some((l) => w.every((t) => l.includes(t)) && playsScene(l)));
  }).map((x) => x.id);
};
/** Unproven signatures that an unbuilt demo film's shot list at least plans. */
export const plannedSignatures = (input: AuditInput): string[] => {
  const d = demoFilm(input);
  return d.built ? [] : unprovenSignatures(input).filter((id) => d.covered.includes(id));
};

function proof(input: AuditInput): Finding[] {
  const {spec: s, files, md} = input;
  const f: Finding[] = [];
  const has = (p: string) => files.includes(p.replace(/^\.\//, ''));
  if (!s.preview) f.push({cost: 3, fix: 'Add a preview: a 5 s loop and a poster still in the style folder, set in style.json "preview".'});
  else {
    if (s.preview.video && !has(s.preview.video)) f.push({cost: 2, fix: `The preview clip ${s.preview.video} is not in the folder: render it, or fix the path.`});
    if (!s.preview.video) f.push({cost: 1, fix: 'The preview has a poster only: add the 5 s loop (preview.video).'});
    if (!has(s.preview.poster)) f.push({cost: 1.5, fix: `The poster ${s.preview.poster} is not in the folder.`});
  }
  if (!s.library) f.push(s.render === 'painted'
    ? {cost: 1, fix: 'A painted style has no drawn scenes: keep 3 proof stills in previews/ so the look can be checked.'}
    : demoFilm(input).built ? {cost: 1, fix: 'The demo film proves the drawing exists, but there are no reusable scenes: ask design-studio to lift its signature moments into library scenes and set "library": {"style", "scenes"}.'}
    : {cost: 3, fix: 'No library link: ask design-studio (video-core/styles) for this style\'s scenes, one per signature, then set "library": {"style", "scenes"}. Never draw them in video-platform.'});
  else {
    if (!s.library.scenes.length) f.push({cost: 2, fix: `The library link (${s.library.style}) lists no scenes: add the scene ids from the kit's catalogue.`});
    else if (s.library.scenes.length < 2) f.push({cost: 0.5, fix: 'One library scene only: ask design-studio for a second, so a video does not repeat it.'});
    const noClip = s.library.scenes.filter((sc) => !has(`previews/${sc}.mp4`));
    if (noClip.length) f.push({cost: Math.min(3, noClip.length), fix: `No clip in previews/ for ${noClip.join(', ')}: render each library scene to previews/<scene>.mp4 (+ .jpg) so the gallery shows it.`});
  }
  // Spec vs proof: a signature nobody has seen is a promise, not a reason to pick the style.
  const unproven = unprovenSignatures(input);
  // A signature only planned in an unbuilt demo film's shot list earns a quarter of the credit, no more.
  const planned = plannedSignatures(input);
  const weightOf = (n: number, p: number) => (4 * (n - p) + 3 * p) / s.signatures.length;
  if (s.signatures.length && unproven.length) f.push({cost: Math.min(4, weightOf(unproven.length, planned.length)), fix: `${unproven.length} of ${s.signatures.length} signatures are shown by no clip and no rendered demo film (${unproven.join(', ')})${planned.length ? `; ${planned.join(', ')} ${planned.length > 1 ? 'are' : 'is'} only written in the demo film's shot list` : ''}: ask design-studio for a scene per signature named after it, or build the demo film that spends it, or drop it.`});
  if (!hasDemoFilm(files, md)) f.push({cost: 1.5, fix: 'No demo film: make one 30-60 s piece on a real subject that spends the signatures in order, and keep its shot list with times in style.md "## Demo film" (render under demo/). Short scene loops prove parts; only a film proves the style holds together.'});
  else {
    // The demo film check: built, a timed shot list, every signature spent, 30-60 s, a real hero.
    const d = demoFilm(input);
    if (!d.built) f.push({cost: 1, fix: `The demo film is a plan only: ask design-studio to build it from the shot list and render it to demo/${s.id}.mp4. A shot list proves nothing until it plays.`});
    if (!d.shots) f.push({cost: 0.75, fix: 'The demo film has no shot list with times: write it in style.md "## Demo film" (one line per shot: time, the library scene it plays, the signature it spends, what the hero does).'});
    else if (d.missing.length) f.push({cost: Math.min(1.5, (1.5 * d.missing.length) / Math.max(1, s.signatures.length)), fix: `The demo film's shot list spends no ${d.missing.join(', ')}: give each signature a timed shot named after it, so the film proves every reason to pick the style.`});
    if (d.seconds !== undefined && (d.seconds < 30 || d.seconds > 60) && d.shots) f.push({cost: 0.25, fix: `The demo film runs about ${d.seconds} s: 30-60 s is long enough to hold together and short enough to rebuild.`});
    if (d.placeholder) f.push({cost: 0.5, fix: 'The demo film\'s hero is a placeholder: use a real object, person or place, so the look review judges a finished frame.'});
  }
  return f;
}

/** A concrete number or limit: digits with a unit, or a spoken measure ("half a second", "a third of the frame"). */
const CONCRETE = /\d+(?:\.\d+)?\s*(?:%|px|ms\b|s\b|sec|seconds?|km\b|m\b|x\b|×|°|fps|frames?|beats?|bpm|db\b|lufs|times|steps?)|\b(?:half|one|two|three|four|five|six|ten|a|an) (?:second|beat|frame|bar|step)s?\b|per second|a second\b|tenfold|twofold|\b(?:a|one|two) (?:third|quarter|half|fifth|tenth)s?\b|\bhalf (?:the|a|of)\b|under a second|\b\d+\s*[–-]\s*\d+|\bdoubles?\b|\btwice the\b/i;
/** A limit a director can hold a move to: how often, never what, only when. */
const LIMIT = /\b(once|twice|at most|no more than|never|only (?:when|on|for|once)|without (?:a|any) (?:cut|stop))\b/i;
/** What a move is for: the meaning it carries or when to use it. */
const PURPOSE = /\b(so\b|to (?:show|make|give|let|keep|put|mark|land|draw|build|stress|feel|read|say|tell|hide|reveal)|shows?|tells?|gives?|means?|reads? as|says|signals?|marks?|stresses|builds?|lands?|weight|draws? the eye|which|when|feels?|makes?|carries|lets|for (?:a|an|the|one|each|every)|until|as if|like a|the way|only (?:for|when|on)|never)\b/i;
const STEPS = /,|;|\bthen\b|→|\band\b/g;
const SYNC = /\bon (?:the |a )?(?:lock|beat|word|hit|landing|cut|stamp|reveal|downbeat|number|count|tick|verdict|ring)|\bon (?:each|every) [\p{L}-]+|\b(?:with|per|for) (?:each|every) [\p{L}-]+|lands? on|as (?:the|each|it|a) [^.,;]{0,30}(?:lands|is said|appears|hits)|each time|every time|when (?:the|a|each)|in sync|on cue/iu;
const MIX = /\d+(?:\.\d+)?\s*(?:db|lufs)\b|under the voice|below the voice|ducks?|ducked|duck(?:ing)?|silence|suck-?out|drops? out|loudest/i;
const NOT_LINE = /\b(it is not|is not a|isn't a|not a |not an |never a |never an |what it is not|never looks like|never becomes|never reads as|unlike)\b/i;

function depth(input: AuditInput): Finding[] {
  const {spec: s, md} = input;
  const f: Finding[] = [];
  const answers = INTENT_IDS.filter((i) => s.camera[i]).map((i) => [i, s.camera[i]!.how] as const);
  if (answers.length) {
    const noNum = answers.filter(([, h]) => !CONCRETE.test(h) && !LIMIT.test(h)).map(([i]) => i);
    if (noNum.length) f.push({cost: 2 * noNum.length / answers.length, fix: `Give a number or limit to the camera answers for ${noNum.join(', ')} (how long, how far, how fast: "a 4 s push to a third of the frame", "holds 2 s"); a director cannot set a move from adjectives.`});
    const noWhy = answers.filter(([, h]) => !PURPOSE.test(h) && !SYNC.test(h)).map(([i]) => i);
    if (noWhy.length) f.push({cost: 1.5 * noWhy.length / answers.length, fix: `Say what the move expresses or when to use it for ${noWhy.join(', ')} ("so the place sits small in the planet", "only when the number lands"); the move alone does not say why.`});
  }
  if (s.signatures.length) {
    // Timed in its own recipe, or in the demo film's shot list where that names it with times.
    const demoLines = mdSection(md, DEMO_SECTION).toLowerCase().split(/[;\n]/);
    const timedInDemo = (id: string) => { const w = idWords(id); return w.length > 0 && demoLines.some((l) => w.every((t) => l.includes(t)) && CONCRETE.test(l)); };
    const untimed = s.signatures.filter((x) => !CONCRETE.test(x.how) && !SYNC.test(x.how) && !timedInDemo(x.id)).map((x) => x.id);
    if (untimed.length) f.push({cost: 2 * untimed.length / s.signatures.length, fix: `Write signatures ${untimed.join(', ')} as timed recipes: the steps in order with seconds or the word each step lands on ("mark A, grow the line over 2 s, land on the number as it is said, hold 2 s, pull back").`});
    const flat = s.signatures.filter((x) => (x.how.match(STEPS)?.length ?? 0) < 2).map((x) => x.id);
    if (flat.length) f.push({cost: 0.5, fix: `Signatures ${flat.join(', ')} are one step: say what happens first, next and last.`});
  }
  if (s.pitfalls.length) {
    const bare = s.pitfalls.filter((p) => !/[:—–]\s*\S|;\s*\S|\s-\s\S|\b(instead|rather than|fix|so that|use |keep |swap|raise|lower|pick|move |cap )\b/i.test(p));
    if (bare.length) f.push({cost: 1.5 * bare.length / s.pitfalls.length, fix: `Pitfalls that name a failure but no fix (${bare.length} of ${s.pitfalls.length}): write each as "failure: the fix", e.g. "${bare[0].slice(0, 50)}${bare[0].length > 50 ? '...' : ''}: <what to do instead>".`});
  }
  const motion = `${s.feel.notes ?? ''}\n${mdSection(md, /motion/)}`;
  const nums = motion.match(new RegExp(CONCRETE.source, 'gi'))?.length ?? 0;
  if (nums < 3) f.push({cost: 1.5 - nums * 0.4, fix: `The motion notes have ${nums} number${nums === 1 ? '' : 's'}: give at least 3 (how fast a move runs, how long a reading holds, the longest the frame may sit still, how long a settle takes).`});
  const sound = `${s.sound.sfx} ${s.sound.instruments} ${s.sound.ambience ?? ''}\n${mdSection(md, /sound/)}`;
  if (!SYNC.test(sound)) f.push({cost: 0.75, fix: 'Say what the sound lands on (a hit on each stamp, a tick per step, a ping on the lock-on): sync is what makes motion feel made.'});
  if (!MIX.test(sound)) f.push({cost: 0.75, fix: 'Give the sound a mix rule: music under the voice by how many dB, where the silence or drop-out goes before the biggest hit, which moment is loudest.'});
  const typeLines = mdRules(md).split('\n').filter((l) => /type|text|label|reading|readout|caption|title|font|instrument|number|subtitle/i.test(l));
  const textSizes = new Set(typeLines.flatMap((l) => [...l.matchAll(/(\d+(?:\.\d+)?)\s*(?:[–-]\s*\d+\s*)?px\b/g)].map((m) => Number(m[1]))));
  if (textSizes.size < 2) f.push({cost: 1, fix: 'Give text sizes per role in px at 1080p (the big reading, labels, instruments or captions); "labels at least 40 px" sets a floor, not a hierarchy.'});
  const pal = Object.entries(s.palette ?? {});
  if (pal.length) {
    const said = (k: string, hex: string) => md.toLowerCase().includes(hex.toLowerCase()) || k.toLowerCase().split(/[-_ ]/).filter((w) => w.length > 2).some((w) => new RegExp(`\\b${w}`, 'i').test(md));
    const silent = pal.filter(([k, h]) => !said(k, h)).map(([k]) => k);
    if (silent.length) f.push({cost: silent.length / pal.length, fix: `Say in "The look" what each colour is for: ${silent.join(', ')} ha${silent.length > 1 ? 've' : 's'} no role (ground, ink, what a second hue marks).`});
  }
  if (!NOT_LINE.test(`${s.essence}\n${mdSection(md, /the look|essence/)}`)) f.push({cost: 1, fix: 'Say what the style is not: name the 2 nearest looks it must never turn into (in "The look"), so a video does not drift into them.'});
  return f;
}

function distinctness({spec: s}: AuditInput, others: Style[]): {findings: Finding[]; nearest?: {id: string; similarity: number}} {
  const top = others.filter((o) => o.id !== s.id).map((o) => ({o, sim: similarity(s, o)})).sort((a, b) => b.sim - a.sim)[0];
  if (!top) return {findings: []};
  const nearest = {id: top.o.id, similarity: Math.round(top.sim * 100) / 100};
  const shared = s.needs.filter((n) => top.o.needs.includes(n));
  const why = shared.length ? `shares the needs ${shared.join(', ')}${top.sim >= 0.3 ? ' and much of its wording' : ''}` : 'says much the same';
  const f: Finding[] = [];
  if (top.sim >= 0.45) f.push({cost: 6, fix: `Near-duplicate of ${top.o.id} (${top.o.title}): it ${why}. Rewrite the essence and bestFor around what only this style can show, give it different needs, or fold it into ${top.o.id}.`});
  else if (top.sim >= 0.3) f.push({cost: 3, fix: `Close to ${top.o.id} (${top.o.title}): it ${why}. Make the essence and bestFor say what this style shows that ${top.o.id} cannot.`});
  else if (top.sim >= 0.2) f.push({cost: 1, fix: `Some overlap with ${top.o.id} (${top.o.title}): it ${why}. A sharper bestFor line would tell them apart in the suggester.`});
  return {findings: f, nearest};
}

function discoverability({spec: s}: AuditInput): Finding[] {
  const f: Finding[] = [];
  if (!s.family) f.push({cost: 2, fix: 'Set family: the gallery shelf it sits on, by what the picture looks like.'});
  if (s.bestFor.length < 2) f.push({cost: s.bestFor.length ? 2 : 3, fix: `Add bestFor: at least 2 plain lines on what content it is best for ("a trend over years"); the suggester matches topics against them (has ${s.bestFor.length}).`});
  const vague = s.bestFor.filter((b) => words(b) < 3);
  if (vague.length) f.push({cost: 0.5, fix: `Make these bestFor lines say what content they mean, in 3+ words: ${vague.map((b) => `"${b}"`).join(', ')}.`});
  if (s.needs.length < 2) f.push({cost: 2, fix: `Add needs: at least 2 tags from NEEDS (src/styles/intents.ts) so the suggester can find it (has ${s.needs.length}).`});
  if (s.needs.length > 5) f.push({cost: 0.5, fix: `${s.needs.length} needs is too broad: keep the 2-5 it is truly best at, or it shows up for everything.`});
  if (!/^(for|to|when)\b/i.test(s.summary.trim())) f.push({cost: 1, fix: 'Start the summary with what it is for ("For numbers that tell a story...") so the gallery card says when to pick it.'});
  return f;
}

function licence({spec: s, md, code = ''}: AuditInput): Finding[] {
  const f: Finding[] = [];
  const text = `${jsonText(s)}\n${md}`;
  if (LIBRARY_NAME.test(text) || LIBRARY_NAME.test(code)) f.push({cost: 5, fix: 'Remove the name of the outside style library from the style files and code: the style holds only our own writing and code.'});
  for (const n of new Set([...text.matchAll(OUTSIDE), ...code.matchAll(OUTSIDE)].map((m) => m[1]))) f.push({cost: 3, fix: `Remove "${n}": describe the technique (what the picture and the camera do), never whose it is.`});
  const homage = HOMAGE.exec(text);
  if (homage) f.push({cost: 1, fix: `"${homage[0]}": say the technique in our own words instead of pointing at someone else's work.`});
  if (BORROWED_CODE.test(code)) f.push({cost: 2, fix: 'The kit carries an adapted-code or licence header: styles hold only our own code now (the credits file was removed); rewrite that code or move it out.'});
  return f;
}

/** The look's fixes with their share of what a reference-level look (9) would add: weak areas 60%, notes the rest. */
function lookCategory(s: Style, stale: StyleAudit['stale'], gainTo9: number): AuditCategory {
  const r = s.review;
  const out = (score: number, items: AuditFix[]): AuditCategory => ({id: 'look', title: AUDIT_WEIGHTS.look.title, weight: 0, score, fixes: items.map((x) => x.fix), items});
  if (!r) return out(0, [{first: true, gain: 0, fix: `Nobody has scored the look yet: run the look review (skills/video-style AUDIT) and record it with vp styles audit <id> --review (style.json "review"). Until then the style scores ${UNREVIEWED_CAP} at most.`}]);
  const items: AuditFix[] = [];
  if (stale) items.push({first: true, gain: 0, fix: `Re-review: the frames changed on ${stale.changed}, after the look review of ${stale.review}; the look score is from frames that are gone. Score the current frames again (skills/video-style AUDIT).`});
  const weak = Object.entries(r.areas).filter(([, v]) => v < 6).sort((a, b) => a[1] - b[1]).map(([k, v]) => `${LOOK_AREAS[k] ?? k} ${v}/10`);
  const share = r.notes.length ? 0.4 / r.notes.length : 0;
  if (weak.length) items.push({gain: gainTo9 * (r.notes.length ? 0.6 : 1), fix: `Weakest in the look: ${weak.join(', ')}. These need drawing work in design-studio, not spec edits.`});
  for (const n of r.notes) items.push({gain: gainTo9 * (weak.length ? share : 1 / r.notes.length), fix: n});
  if (r.against === 'essence') items.push({gain: 0, fix: 'Scored against the essence only: when a channel has a reference video study, score it next to that.'});
  return out(r.score, items);
}

/** The overall from a look and a files score (the formula above). */
const overallOf = (look: number | undefined, files: number, unfinished: boolean) => {
  const s = look === undefined ? Math.min(UNREVIEWED_CAP, files) : Math.min(look + 1, r1(LOOK_SHARE * look + (1 - LOOK_SHARE) * files));
  return unfinished ? Math.min(UNFINISHED_CAP, s) : s;
};

/** Why a style is not ready to ship (empty: ready). */
export const readiness = (input: AuditInput, a: Pick<StyleAudit, 'look' | 'stale'>): string[] => {
  const out: string[] = [];
  if (a.look === undefined) out.push('no look review');
  else if (a.look < READY_SCORE) out.push(`look ${a.look} under ${READY_SCORE}`);
  if (a.stale) out.push(`look review ${a.stale.review} is older than the frames (${a.stale.changed}): re-review`);
  const d = demoFilm(input);
  if (!d.built) out.push('no demo film built');
  else if (d.missing.length) out.push(`demo film misses ${d.missing.join(', ')}`);
  if (/TODO/.test(jsonText(input.spec)) || /TODO/.test(input.md)) out.push('TODO left');
  return out;
};

const byGain = (a: AuditFix, b: AuditFix) => Number(!!b.first) - Number(!!a.first) || b.gain - a.gain;

/** Score one style against the rest of the library. */
export const auditStyle = (input: AuditInput, others: Style[] = []): StyleAudit => {
  const d = distinctness(input, others);
  const scored = [
    cat('completeness', completeness(input)), cat('camera', camera(input)), cat('standard', standard(input)), cat('proof', proof(input)),
    cat('depth', depth(input)), cat('distinctness', d.findings), cat('discoverability', discoverability(input)), cat('licence', licence(input)),
  ];
  const total = scored.reduce((t, c) => t + c.cat.weight, 0);
  const unfinished = /TODO/.test(jsonText(input.spec)) || /TODO/.test(input.md);
  const filesOf = (cats: {score: number; weight: number}[]) => r1(cats.reduce((t, c) => t + c.score * c.weight, 0) / total);
  const files = filesOf(scored.map((x) => x.cat));
  const look = input.spec.review?.score;
  // Complete files lift a reviewed look by 1 point at most: a weak look never beats an unreviewed one.
  const score = overallOf(look, files, unfinished);
  // Gain of each file finding: the overall with that finding alone fixed, minus the overall now.
  for (const sc of scored) {
    sc.cat.items = sc.findings.map((f) => {
      const without = sc.findings.filter((x) => x !== f);
      const filesNow = filesOf(scored.map((x) => (x === sc ? {score: catScore(without), weight: x.cat.weight} : x.cat)));
      return {fix: f.fix, gain: Math.round(Math.max(0, overallOf(look, filesNow, unfinished && !f.todo) - score) * 100) / 100};
    }).sort(byGain);
    sc.cat.fixes = sc.cat.items.map((x) => x.fix);
  }
  const r = input.spec.review;
  const stale = r && input.changed && input.changed.slice(0, 10) > r.at.slice(0, 10) ? {review: r.at.slice(0, 10), changed: input.changed.slice(0, 10)} : undefined;
  const lookCat = lookCategory(input.spec, stale, look === undefined ? 0 : Math.max(0, overallOf(9, files, unfinished) - score));
  const notReady = readiness(input, {look, stale});
  const declared = input.spec.status;
  return {id: input.spec.id, score, files, ...(look !== undefined ? {look} : {}), categories: [lookCat, ...scored.map((x) => x.cat)], ...(d.nearest ? {nearest: d.nearest} : {}),
    status: declared !== 'draft' && !notReady.length ? 'ready' : 'draft', ...(declared ? {declared} : {}), notReady, ...(stale ? {stale} : {})};
};

/** Every style against the others. */
export const auditAll = (inputs: AuditInput[]): StyleAudit[] => inputs.map((i) => auditStyle(i, inputs.map((x) => x.spec)));

/** Weighted points a category loses: the look carries LOOK_SHARE of the overall, the files the rest (the tie-break
 *  when gains are equal, e.g. under the unreviewed cap where no file fix moves the score). */
const lost = (a: StyleAudit, c: AuditCategory) => c.id === 'look' ? (10 - c.score) * LOOK_SHARE * 100 : (10 - c.score) * c.weight * (a.look === undefined ? 1 : 1 - LOOK_SHARE);
/** The fixes worth doing first: prerequisites, then the biggest gain in the overall score, then the category that loses
 *  the most weighted points. */
export const topFixes = (a: StyleAudit, n = 3): {category: CategoryId; fix: string; gain: number}[] =>
  a.categories.flatMap((c) => c.items.map((x, i) => ({c, x, i}))).sort((p, q) => byGain(p.x, q.x) || lost(a, q.c) - lost(a, p.c) || p.i - q.i)
    .slice(0, n).map(({c, x}) => ({category: c.id, fix: x.fix, gain: x.gain}));

/** Styles a loop has not finished: under the gate score, a stale look review, or (with ready) not ready to ship. */
export const gateFailures = (audits: StyleAudit[], min = READY_SCORE, ready = false) => audits.flatMap((a) => {
  const why = [...(a.score < min ? [`${a.score} under ${min}`] : []), ...(a.stale ? [`re-review (frames changed ${a.stale.changed})`] : []),
    ...(ready && a.status !== 'ready' ? a.notReady.filter((x) => !/re-review/.test(x)) : [])];
  return why.length ? [{id: a.id, score: a.score, why, next: topFixes(a, 1)[0]?.fix}] : [];
});

/** Plain-text report for the CLI. */
const gainTag = (x: AuditFix) => (x.first ? '[first] ' : x.gain >= 0.05 ? `[+${x.gain.toFixed(1)}] ` : '');
export const auditLines = (a: StyleAudit): string[] => [
  `${a.id}: ${a.score}/10 (look ${a.look ?? 'not reviewed'}, files ${a.files}; overall = ${LOOK_SHARE * 100}% look + ${Math.round((1 - LOOK_SHARE) * 100)}% files, at most look + 1)${a.nearest ? `  (nearest: ${a.nearest.id}, ${Math.round(a.nearest.similarity * 100)}% alike)` : ''}`,
  `  status: ${a.status}${a.declared === 'ready' && a.status !== 'ready' ? ' (style.json says ready)' : ''}${a.notReady.length ? `: ${a.notReady.join('; ')}` : ''}`,
  ...a.categories.flatMap((c) => [`  ${c.title.padEnd(17)} ${c.id === 'look' && a.look === undefined ? ' n/a' : String(c.score).padStart(4)}  (${c.id === 'look' ? `${LOOK_SHARE * 100}% of the score` : `weight ${c.weight}`})`, ...c.items.map((x) => `      - ${gainTag(x)}${x.fix}`)]),
  ...(topFixes(a, 3).length ? ['  Biggest gains first:', ...topFixes(a, 3).map((x, i) => `    ${i + 1}. ${x.gain >= 0.05 ? `+${x.gain.toFixed(1)} ` : ''}${x.fix}`)] : []),
];
