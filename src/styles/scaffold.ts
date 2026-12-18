/**
 * The style maker's scaffold (vp styles new) and the example-video study's measures (vp style add / vp style measure),
 * on one map of sections, so a study fills the scaffold 1:1:
 *
 *   essence     the traits that make one frame read as the style, and what it is not
 *   look        finish, a role for every colour, text size per role, the hero subject
 *   motion      numbers: speed, holds, the longest still, shot lengths
 *   camera      each intent: what the move expresses + a number or limit; framing; transitions
 *   sound       sync points, the mix rule, the silence rule
 *   signatures  each a timed recipe (steps with seconds or the word they land on)
 *   demo        the 30-60 s demo film: hero subject and a timed shot list that spends every signature
 *   pitfalls    "failure: fix"
 *
 * Every part starts as a TODO that asks for the deep version (a number, a role, a time), so a new style is born at the
 * auditor's depth bar and stays `status: draft` until its demo film is built and its look is reviewed. Browser-safe.
 */
import {INTENT_IDS, type Intent, type Move} from './intents';
import {Style} from './spec';

export type SectionKey = 'essence' | 'look' | 'motion' | 'camera' | 'sound' | 'signatures' | 'demo' | 'pitfalls';

/** What `vp style measure` writes to style/<study>/measure.json (cli/style_measure.py + text sizes + beats). */
export type StudyMeasures = {
  seconds: number;
  size?: [number | null, number | null];
  shots: {count: number; perMinute: number; median: number; p25: number; p75: number; longest: number; cuts?: number[]};
  camera: {share: Record<string, number>; speed: {median: number; p90: number; max: number}; moves?: {start: number; end: number; move: string; speed: number; hold: number}[]};
  holds: {median: number; longest: number};
  palette: {hex: string; share: number; role: string}[];
  sound: null | {lufs: number | null; lra: number | null; silences: number[][]; onsets: number; onsetsPerMinute: number; hitsPerMinute?: number;
    cutsOnOnsets: number | null; silenceBeforeHit: number[][]; strongest: number[]};
  signatures: {start: number; end: number; move: string; recipe: string}[];
  frames: string[];
  /** Text line heights in px at 1080p, read from the reference frames (macOS Vision); undefined off macOS. */
  text?: {lines: number; display: number; body: number; smallest: number; under40: number};
  /** The beat grid (librosa, when `vp beats setup` has been run): tempo and how many cuts land on a beat. */
  beats?: {bpm: number; cutsOnBeat: number | null};
};

const pct = (x: number) => `${Math.round(x * 100)}%`;
const s1 = (x: number) => `${Math.round(x * 10) / 10}`;

/** The study's measures, as lines under the scaffold's sections (the same keys as the scaffold). */
export function studySections(m: StudyMeasures): Record<SectionKey, string[]> {
  const cam = Object.entries(m.camera.share).map(([k, v]) => `${k} ${pct(v)}`).join(', ');
  const moves = (m.camera.moves ?? []).slice(0, 6).map((x) => `${s1(x.start)}-${s1(x.end)} s ${x.move} at ${x.speed} frame/s${x.hold >= 1 ? `, then holds ${x.hold} s` : ''}`);
  const snd = m.sound;
  return {
    essence: [`Study: ${m.seconds} s, ${m.shots.count} shot${m.shots.count === 1 ? '' : 's'}. Name the traits you can see on every reference frame; say which nearby look it never turns into.`],
    look: [
      `Study palette (share of the picture, role guessed; check on the frames): ${m.palette.map((p) => `${p.role} ${p.hex} (${p.share}%)`).join(', ')}.`,
      ...(m.text ? [`Study text (line height at 1080p, ${m.text.lines} lines read): display ${m.text.display} px, body ${m.text.body} px, smallest ${m.text.smallest} px; ${pct(m.text.under40)} of lines under 40 px (ours stay at 40 or more).`] : ['Study text: not measured (needs macOS): read the sizes off the reference frames.']),
    ],
    motion: [
      `Study shots: median ${m.shots.median} s (p25 ${m.shots.p25}, p75 ${m.shots.p75}, longest ${m.shots.longest}), ${m.shots.perMinute} cuts a minute.`,
      `Study holds: a still stretch inside a shot runs ${m.holds.median} s at the median, ${m.holds.longest} s at the longest.`,
      `Study speed: moves run ${m.camera.speed.median} frame/s at the median, ${m.camera.speed.p90} at p90 (a maxSpeed of ${Math.min(0.3, Math.max(0.05, m.camera.speed.p90 || 0.15)).toFixed(2)} keeps them).`,
    ],
    camera: [`Study camera (share of time): ${cam || 'none measured'}.`, ...moves.map((x) => `Study move: ${x}.`)],
    sound: snd ? [
      `Study loudness: ${snd.lufs ?? '?'} LUFS integrated, range ${snd.lra ?? '?'} LU.`,
      `Study sync: ${snd.onsetsPerMinute} onsets a minute (${snd.hitsPerMinute ?? '?'} hard hits)${snd.cutsOnOnsets != null ? `; ${pct(snd.cutsOnOnsets)} of cuts land on an onset` : ''}${m.beats ? `; ${m.beats.bpm} BPM${m.beats.cutsOnBeat != null ? `, ${pct(m.beats.cutsOnBeat)} of cuts on a beat` : ''}` : ''}. Strongest hits at ${snd.strongest.map((t) => `${t} s`).join(', ') || 'none'}.`,
      `Study silence: ${snd.silences.length} silence${snd.silences.length === 1 ? '' : 's'} of 0.25 s or more; ${snd.silenceBeforeHit.length} right before a hit or cut (${snd.silenceBeforeHit.slice(0, 4).map(([a, b]) => `${a}-${b} s`).join(', ') || 'none'}).`,
    ] : ['Study sound: the video has no audio track.'],
    signatures: m.signatures.map((x, i) => `Study candidate ${i + 1} (${x.start}-${x.end} s, ${x.move}): ${x.recipe}. Name what it does in our words; keep the timing.`),
    demo: [`Study reference frames for the look review: ${m.frames.join(', ') || 'none'} (score the reference on these first).`],
    pitfalls: [],
  };
}

/** A camera grammar that already keeps the auditor's rules (still count and compare, one hit on the punchline). */
export const DEFAULT_MOVES: Record<Intent, Move> = {establish: 'pull', focus: 'push', reveal: 'locked', context: 'pull', cause: 'pan', compare: 'locked', count: 'locked', punchline: 'crash', breath: 'drift', section: 'tilt'};

const RECIPE = 'TODO timed recipe: 0-1 s <first step>; 1-3 s <next step>, landing on <the word or beat>; hold 2 s; <how it leaves>';
const PITFALL = 'TODO <the failure>: <the fix>';

export type ScaffoldOptions = {
  id: string;
  /** Start from one of ours: every borrowed sentence comes marked TODO for rewriting. */
  like?: Style;
  /** The study it comes from: its folder (for the notes) and its measures (measure.json), plus basic notes. */
  study?: {dir: string; measures?: StudyMeasures; notes?: string[]};
};

/** style.json + style.md for a new style, every deep part asked for from the start (status draft). */
export function scaffoldStyle(o: ScaffoldOptions): {spec: Style; md: string} {
  const {id, like} = o;
  const m = o.study?.measures;
  const was = (t: string) => `TODO rewrite in this style's own words (${like?.id} says: ${t})`;
  const roles = Object.fromEntries((m?.palette ?? []).filter((p) => ['ground', 'ink', 'second', 'accent'].includes(p.role)).map((p) => [p.role, p.hex]));
  const palette = like?.palette ?? {ground: '#111111', ink: '#eeeeee', second: '#777777', accent: '#e5484d', ...roles};
  const speed = m ? Math.round(Math.min(0.3, Math.max(0.05, m.camera.speed.p90 || 0.15)) * 100) / 100 : 0.2;
  const draft = like ? {
    ...like, id, title: 'TODO name', summary: 'For TODO: what content this style is for', essence: was(like.essence), status: 'draft',
    camera: Object.fromEntries(INTENT_IDS.map((i) => [i, {move: like.camera[i].move, how: was(like.camera[i].how)}])),
    feel: {...like.feel, notes: was(like.feel.notes ?? '')},
    transitions: like.transitions.map((t) => ({id: t.id, how: was(t.how)})),
    sound: {sfx: was(like.sound.sfx), instruments: was(like.sound.instruments), ...(like.sound.ambience ? {ambience: was(like.sound.ambience)} : {})},
    variation: like.variation.map(was), pitfalls: like.pitfalls.map(was), bridges: like.bridges.map((b) => ({id: b.id, how: was(b.how)})),
    signatures: like.signatures.map((s) => ({...s, fits: was(s.fits), how: was(s.how)})), bestFor: like.bestFor.map(was),
    library: undefined, preview: undefined, review: undefined,
  } : {
    id, title: 'TODO name', summary: 'For TODO: what content this style is for', status: 'draft',
    render: 'scenes', skip: ['look', 'images'], scenes: true,
    essence: 'TODO: the one sentence that never changes (the picture, the medium, what every move means)',
    fonts: {display: {latin: 'TODO', devanagari: 'Noto Sans Devanagari', telugu: 'Noto Sans Telugu'}, text: {latin: 'TODO', devanagari: 'Noto Sans Devanagari', telugu: 'Noto Sans Telugu'}},
    palette,
    fps: 30,
    camera: Object.fromEntries(INTENT_IDS.map((i) => [i, {move: DEFAULT_MOVES[i], how: `TODO: what this ${DEFAULT_MOVES[i]} expresses in this medium (so the viewer ...) and a number or limit (how long, how far, how fast)`}])),
    feel: {ease: 'in-out', maxSpeed: speed, ...(m && m.holds.median >= 1.5 ? {hold: Math.round(m.holds.median * 10) / 10} : {}),
      notes: 'TODO numbers: how fast moves run (share of the frame a second), how long a key reading holds (at least 1.5 s), the longest the frame may sit still, how long a settle takes'},
    transitions: [{id: 'todo-cut', how: 'TODO: a transition made from the medium itself, never a default fade'}, {id: 'todo-section', how: 'TODO: how a new section arrives'}],
    sound: {sfx: 'TODO sync: what lands on what (a hit on each stamp, a tick per step)', instruments: 'TODO instruments; the mix: music N dB under the voice, about -14 LUFS', ambience: 'TODO ambience, and the silence rule: N s of true silence before the biggest hit'},
    variation: ['TODO', 'TODO', 'TODO', 'TODO'],
    pitfalls: [PITFALL, PITFALL, PITFALL],
    uses: ['video', 'scene'],
    bridges: [{id: 'todo-in', how: 'TODO: how it enters a host video'}, {id: 'todo-out', how: 'TODO: how it leaves'}],
    signatures: [
      {id: 'todo-one', fits: 'TODO: the content it fits', intents: ['reveal'], how: RECIPE},
      {id: 'todo-two', fits: 'TODO: the content it fits', intents: ['punchline'], how: RECIPE},
    ],
    bestFor: ['TODO: content it is best for', 'TODO: a second kind of content'],
    needs: [],
  };
  const spec = Style.parse(JSON.parse(JSON.stringify(draft)));
  const st = m ? studySections(m) : undefined;
  const from = (k: SectionKey) => (st?.[k].length ? st[k].map((l) => `- ${l} (TODO: use, then delete this line)`) : []);
  const colourLines = Object.entries(spec.palette ?? {}).map(([k, hex]) => k === 'accent'
    ? `  - accent (${hex}) means one thing only: TODO. Nothing else uses it.`
    : `  - ${k} (${hex}): TODO what it is for (ground, ink, what a second hue marks).`);
  const sigRows = spec.signatures.map((x, i) => `| ${i + 2} | TODO s | TODO: the hero in this moment | TODO move, speed | ${x.id} |`);
  const md = [
    `# Style: TODO name`, '',
    'TODO: two or three sentences: what a video in this style looks like, how it is made (code scenes from the design-studio style library, painted images, or both), and which explainer steps it skips.',
    ...(like ? ['', `Started like ${like.id} (templates/styles/${like.id}/): every sentence is to be rewritten for this style, and the essence must say what it does that ${like.id} does not.`] : []),
    ...(o.study ? ['', `Learned from the study ${o.study.dir}: borrow techniques, never identity (no words, names, characters, logos or music of theirs).`] : []),
    '', '## Essence, and what it is not',
    '- TODO: the 3-5 traits that make one frame read as this style at a glance.',
    '- It is not TODO <the nearest look> and not TODO <the second nearest>: TODO the line between them.',
    ...from('essence'),
    '', '## Order', 'Topic → Facts → Story → Shots → Voice → Soundtrack → Scenes → Build → Review → Audit → Publish. TODO: what this style adds or skips.',
    '', '## The look',
    '- Finish: TODO the medium (grain, paper, light, depth) and how the scenes imitate it.',
    '- Colour roles (one meaning each):', ...colourLines,
    '- Text sizes at 1080p (reading text at least 40 px): the big reading TODO px, labels TODO px, captions TODO px; credits may be smaller.',
    '- Hero subject: TODO the real object, person or place a video centres on (never a placeholder box); it fills at least a quarter of the frame.',
    ...from('look'),
    '', '## Motion',
    '- Camera moves run continuously at an even rate (zooms at a log rate), never stop-start; no move faster than feel.maxSpeed.',
    '- A key reading or lock-on holds at least 1.5 s before the next move.',
    '- Numbers: moves run at TODO of the frame a second; a reading holds TODO s; the frame never sits still longer than TODO s; a settle takes TODO s; shots run TODO s.',
    '- TODO: what moves in the frame, what never moves.',
    ...from('motion'),
    '', '## Camera',
    'Each intent in style.json "camera" says what the move expresses and gives a number or a limit ("a 3 s push until the town fills a third of the frame, so the eye lands on one stop").',
    '- Framing: TODO the subject\'s size at key moments and where text lives.',
    '- Transitions: TODO the medium\'s own; never a default fade or dissolve.',
    ...from('camera'),
    '', '## Sound',
    '- Sync: TODO what lands on what (a hit as each mark lands, a tick per step).',
    '- Mix: the voice on top; music TODO dB under the voice; about -14 LUFS.',
    '- Silence: TODO s of true silence before the biggest hit, and what may sound in it.',
    ...from('sound'),
    '', '## Library scenes',
    'Drawn by design-studio (video-core/styles), never in video-platform. One scene request per signature: what it shows, its props, its length, and its timed recipe (style.json "signatures" how: steps with seconds).',
    ...from('signatures'),
    '', '## Demo film',
    `- A TODO s film (30-60 s) on one hero subject: TODO a real object, person or place, never a placeholder. It spends every signature, in order. Rendered to demo/${id}.mp4 by design-studio.`,
    '- The look review is scored on its frames; the style stays draft until it is built and the review is 8 or more.',
    '',
    '| # | Time | Shot | Camera | Signature |', '|---|---|---|---|---|',
    '| 1 | 0-TODO s | TODO: the opening on the hero | TODO move, speed | - |',
    ...sigRows,
    `| ${sigRows.length + 2} | TODO s | TODO: the ending | TODO | - |`,
    ...from('demo'),
    '', '## As a guest scene', 'TODO: what it is for inside another style\'s video, and how its bridges bring it in and out.',
    '', '## Hard rules',
    '- Labels and on-screen text at least 40 px (credits may be smaller); meaningful lines 8-12 px, never thinner than 6.',
    '- The hero fills at least a quarter of the frame; nothing off screen.',
    '- One accent colour with one meaning.',
    '- TODO: this style\'s own rules.',
    '', '## Pitfalls', '- TODO <the failure>: <the fix>.', '- TODO <the failure>: <the fix>.', '- TODO <the failure>: <the fix>.',
    ...(o.study?.notes?.length ? ['', '## From the study (TODO: use these, then delete this section)', ...o.study.notes] : []),
    '',
  ].join('\n');
  return {spec, md};
}
