/**
 * Early gates: the visual standard checked at the step that causes a problem, not only on the finished render.
 *   visuals  pace estimated from the storyboard (voice timing estimated from word counts)
 *   voice    narration wpm exact (word timings), pace with real scene lengths
 *   stills   framing (solid, centre) measured on the settled still of every scene (vp stills writes stills-standard.json)
 *   render   everything, measured on the video (render.json), as before
 * A failure names the step that fixes it and the instruction to give it, so the studio (and Autopilot) can rerun that
 * step with the failures as feedback. Estimates warn; measured results block approval. Pure (tested in test/early-gates.test.ts).
 */
import type {Plan, PlannedScene} from '../engine/plan';
import type {Standard} from '../schema/channel';
import {speechWpm} from './index';
import {WATCH_RUBRIC, type WatchResult} from './watch';

export type GateAt = 'script' | 'media' | 'visuals' | 'localize' | 'voice' | 'stills' | 'watch';
export type GateCheck = {
  at: GateAt; ok: boolean;
  /** Plain-language failures, one per problem. */
  fails: string[];
  /** true: from estimates (warns only). false: measured (blocks approval until fixed). */
  estimated: boolean;
  /** The step that fixes it and what to tell it; null when it is a setting, not something a step can redo. */
  fix: {step: string; instruction: string} | null;
  /** A setting to change instead, when fix is null or as well. */
  advice?: string;
  /** A report shown on the step whether or not the gate passes (e.g. library usage at Visuals). */
  summary?: string;
  lang?: string;
  /** Scene ids the failures name. Set: the fix is scoped to these scenes (the rerun edits them, not the whole storyboard). */
  scenes?: string[];
};

const TIME_KEY = /^(at|.+At)$/;
/** Frames inside a scene where something new happens on screen: resolved time props (at, revealAt...) and sound cues. */
export const sceneBeats = (s: PlannedScene): number[] => beatsOf(s).beats;

/**
 * A time entry that carries nothing but its time (`{at: 96}` in a list) puts nothing on screen: it is a re-flash of
 * what is already there, not a beat. They are left out of the count and reported (a worker fixing a failing pace
 * check by adding them passed the check with 109 of them in one video, and the review sent it back).
 */
export const beatsOf = (s: PlannedScene): {beats: number[]; bare: number} => {
  const out: number[] = []; let bare = 0;
  const walk = (v: unknown, key: string, nested: boolean) => {
    if (typeof v === 'number' && TIME_KEY.test(key)) out.push(v);
    else if (Array.isArray(v)) v.forEach((x) => walk(x, key, true));
    else if (v && typeof v === 'object') {
      const keys = Object.keys(v);
      if (nested && keys.length && keys.every((k) => TIME_KEY.test(k))) { bare += keys.length; return; }
      for (const [k, x] of Object.entries(v)) walk(x, k, true);
    }
  };
  walk(s.props, '', false);
  for (const x of s.sfx) out.push(x.frame);
  return {beats: out.filter((f) => f > 0 && f < s.durationInFrames).sort((a, b) => a - b), bare};
};

/** Longest stretch in each scene with no new visual beat (the cut into the scene counts as one), seconds. */
export const beatGaps = (plan: Plan) => plan.scenes.map((s) => {
  const marks = [0, ...sceneBeats(s), s.durationInFrames];
  let longest = 0, from = 0;
  for (let i = 1; i < marks.length; i++) if (marks[i] - marks[i - 1] > longest) { longest = marks[i] - marks[i - 1]; from = marks[i - 1]; }
  return {id: s.id, seconds: +(longest / plan.fps).toFixed(1), from: +(from / plan.fps).toFixed(1), sceneSeconds: +(s.durationInFrames / plan.fps).toFixed(1)};
});

/** How the pace check counts, in words a storyboard author can act on (worker prompt, gate instruction, vp pace). */
export const PACE_RULE = 'A beat is a moment something new appears: the cut into the scene, each time prop (`at`, or a name ending in `At`) whose time falls inside the scene, and each sound cue. A time entry with nothing else in it (`{"at": "@key+2.5"}`) shows nothing new and does not count: give the beat something to show (a new label, number, figure or build), and tie its time to a narration marker (`@marker`, `@marker+0.4`), not to raw seconds, which drift with the voice. The longest stretch between two beats (or a beat and the scene end) is what is measured; before the voice exists a scene\'s length is estimated from its narration.';

const list = (xs: string[], n = 6) => xs.length > n ? `${xs.slice(0, n).join('; ')}; and ${xs.length - n} more` : xs.join('; ');

/**
 * Pace gate. estimated = no real voice yet (Visuals); with a voice manifest (Voice) the scene lengths are real, and
 * wpm is measured from word timings. Beats are what the storyboard declares; components that animate on their own
 * may move more, so the beat-gap part stays a warning even with a real voice.
 */
export const paceGate = (plan: Plan, std: Standard, o: {estimated: boolean; at: GateAt; lang?: string; freeVoice?: boolean; speechOnly?: boolean}): GateCheck => {
  const max = std.pace.maxBeatGapS;
  // speechOnly: the storyboard is still the beat sheet's seed (voice first), so there are no visual beats to judge yet.
  const long = o.speechOnly ? [] : beatGaps(plan).filter((g) => g.seconds > max);
  const fails = long.map((g) => `${g.id}: ${g.seconds}s with no new visual beat${g.from ? ` from ${g.from}s` : ''} (scene ${g.sceneSeconds}s, limit ${max}s)`);
  const bare = o.speechOnly ? [] : plan.scenes.map((s) => ({id: s.id, n: beatsOf(s).bare})).filter((x) => x.n);
  const bareNote = bare.length ? `${bare.reduce((a, x) => a + x.n, 0)} time entr${bare.reduce((a, x) => a + x.n, 0) > 1 ? 'ies' : 'y'} with nothing else in ${bare.length > 1 ? 'them' : 'it'} (${list(bare.map((x) => `${x.id} ×${x.n}`), 8)}) show nothing new and are not counted as beats.` : '';
  const wpm = o.estimated ? undefined : speechWpm(plan);
  // Dead air: the longest pause between two spoken words (measured voice only). The 13 Dec draft had 8.7 s at 0:20.
  const air = o.estimated || o.speechOnly || std.pace.maxVoiceGapS == null ? [] : voiceGaps(plan).filter((g) => g.seconds > std.pace.maxVoiceGapS!);
  for (const g of air) fails.push(`dead air: ${g.seconds}s with no voice at ${g.at}s (in ${g.scene}; limit ${std.pace.maxVoiceGapS}s)`);
  const fastWpm = wpm != null && std.pace.maxWpm != null && wpm > std.pace.maxWpm;
  if (fastWpm) fails.unshift(`narration ${wpm} wpm, limit ${std.pace.maxWpm}`);
  // Every failing scene is named, in a short form: a fix can only reach the scenes it is told about (a list cut at
  // 20 left the rest failing on the next check).
  const named = long.map((g) => `${g.id} ${g.seconds}s${g.from ? ` from ${g.from}s` : ''} of ${g.sceneSeconds}s`).join('; ');
  const instruction = long.length
    ? `The visual standard allows at most ${max}s without a new visual beat and ${std.pace.maxFrozenS}s of a frozen frame. ${long.length} scene${long.length > 1 ? 's' : ''} break it${o.lang ? ` in ${o.lang}` : ''}${o.estimated ? ' (estimated from the script length)' : ''}, as "scene longest-gap from-when of scene-length": ${named}. ${PACE_RULE} \`vp pace <video>\` runs this same check: run it after your edits until it passes. In storyboard.json give each one more beats (time props such as at / revealAt tied to narration markers, builds, counters, sound cues) or split it into shorter scenes. Each new beat must show new content (a new object, label, number, build or photo) and name its motion in motion.beats; never add camera zooms, pulses or restyles just to move. Do not change the narration.${bareNote ? ` ${bareNote}` : ''}`
    : '';
  return {
    at: o.at, lang: o.lang, ok: fails.length === 0, fails,
    // Only a measured wpm of the real (paid) voice blocks. A free draft voice's speed is the tool's, not the
    // script's: it warns. Beat gaps stay estimates (components can animate on their own) and go back to Visuals.
    estimated: !(fastWpm && !o.freeVoice),
    fix: long.length ? {step: 'visuals', instruction: instruction + (air.length ? ` Also close the dead air (${air.map((g) => `${g.scene} ${g.seconds}s`).join(', ')}): shorten the scene's hold after its last word or drop a scene with no narration.` : '')}
      : air.length ? {step: 'visuals', instruction: `Dead air: ${air.map((g) => `${g.seconds}s with no voice at ${g.at}s in ${g.scene}`).join('; ')} (limit ${std.pace.maxVoiceGapS}s). Shorten the hold after the scene's last word (scene duration / hold), or drop a scene that has no narration. Do not change the narration.`} : null,
    ...(bareNote && !long.length ? {summary: bareNote} : {}),
    ...(long.length || air.length ? {scenes: [...new Set([...long.map((g) => g.id), ...air.map((g) => g.scene)])]} : {}),
    ...(fastWpm ? {advice: o.freeVoice
      ? `The free draft voice speaks faster than the standard (a warning only: the paid voice is what counts). To hear it slower, lower DRAFT_RATE_${(o.lang ?? 'en').toUpperCase().replace('-', '_')} (or ESPEAK_SPEED on Linux) and run Voice again with --force.`
      : 'Slow the voice down (channel.yaml voices: speed) or trim the narration, then run Voice again.'} : {}),
  };
};

/** Pauses between consecutive spoken words across the whole timeline (absolute), longest first. */
export const voiceGaps = (plan: Plan) => {
  const w = plan.scenes.flatMap((s) => s.words.map((x) => ({scene: s.id, from: s.from + x.from, to: s.from + x.to}))).sort((a, b) => a.from - b.from);
  const out: {scene: string; at: number; seconds: number}[] = [];
  for (let i = 1; i < w.length; i++) {
    const g = (w[i].from - w[i - 1].to) / plan.fps;
    if (g > 0) out.push({scene: w[i].scene, at: Math.round((w[i - 1].to / plan.fps) * 10) / 10, seconds: Math.round(g * 10) / 10});
  }
  return out.sort((a, b) => b.seconds - a.seconds);
};

/** Framing measured on stills: median over scenes, like the render's median over frames. */
export type StillsScores = {solidMedian: number; centreX: number; scenes: {id: string; solid: number; cx: number}[]};
export const framingGate = (s: StillsScores, std: Standard, lang?: string): GateCheck => {
  const {solid, focalBand} = std.framing;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const fails: string[] = [];
  if (solid && (s.solidMedian < solid[0] || s.solidMedian > solid[1])) fails.push(`content covers ${pct(s.solidMedian)} of the frame, standard ${pct(solid[0])}-${pct(solid[1])}`);
  if (focalBand && (s.centreX < focalBand[0] || s.centreX > focalBand[1])) fails.push(`content centre at ${pct(s.centreX)} across, standard ${pct(focalBand[0])}-${pct(focalBand[1])}`);
  const worst = solid ? s.scenes.filter((x) => x.solid < solid[0] || x.solid > solid[1]).map((x) => `${x.id} ${pct(x.solid)}`) : [];
  const off = focalBand ? s.scenes.filter((x) => x.cx < focalBand[0] || x.cx > focalBand[1]).map((x) => `${x.id} ${pct(x.cx)}`) : [];
  const instruction = [
    'The settled stills miss the visual standard\'s framing.',
    worst.length && solid ? `Scenes outside ${pct(solid[0])}-${pct(solid[1])} coverage: ${list(worst, 20)}. Make the subject bigger (or smaller) in storyboard.json props: larger type, larger diagrams, fewer empty areas.` : '',
    solid && s.solidMedian < solid[0] ? `Most frames are too empty (median ${pct(s.solidMedian)}): enlarge the main element and add supporting shapes, labels or icons so content fills ${pct(solid[0])}-${pct(solid[1])} of the frame.` : '',
    off.length && focalBand ? `Scenes off centre (${pct(focalBand[0])}-${pct(focalBand[1])} across): ${list(off, 20)}. Centre the main subject.` : '',
    'Do not change the narration.',
  ].filter(Boolean).join(' ');
  // A median that is off with no single scene to blame is a whole-video problem: not scoped.
  const named = [...new Set([...worst, ...off].map((x) => x.split(' ')[0]))];
  return {at: 'stills', lang, ok: fails.length === 0, fails, estimated: false, fix: fails.length ? {step: 'visuals', instruction} : null, ...(fails.length && named.length ? {scenes: named} : {})};
};

/** Median of numbers (empty -> NaN). */
export const median = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); return a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : NaN; };

/**
 * Pace measured before the render: a quick low-res render of every 0.2 s (the samples motion_bench takes anyway),
 * measured exactly like the draft. Stills runs it, so a scene that holds still or has no new visual beat goes back
 * to Visuals by name before Render. The draft render's check stays as the final confirmation.
 */
export type PaceRuns = {longestFrozenS: number; longestGapS: number; frozen: [number, number][]; gaps: [number, number][]};
const probeGapOf = (maxBeatGapS: number) => +(maxBeatGapS - 0.4).toFixed(1);

export const paceProbeGate = (r: PaceRuns, std: Standard, plan: {fps: number; scenes: {id: string; from: number; durationInFrames: number}[]}, lang?: string): GateCheck => {
  const {maxFrozenS, maxBeatGapS} = std.pace;
  const sceneAt = (t: number) => plan.scenes.find((x) => t * plan.fps >= x.from && t * plan.fps < x.from + x.durationInFrames)?.id ?? '?';
  const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const where = (xs: [number, number][]) => [...xs].sort((a, b) => b[1] - a[1]).map(([t, len]) => `${sceneAt(t)} at ${clock(t)} (${len}s)`);
  const fails: string[] = [];
  const frozen = where(r.frozen), gaps = where(r.gaps);
  // A gap with no still stretch inside it is busy, not empty: constant motion hides the beats (the measure counts a beat
  // only when a change stands out from the motion around it). 14 Dec reel loop: the microwave reel's field arrows
  // flipped for 3 s and Visuals added more motion five times running.
  const busy = where(r.gaps.filter(([t, len]) => len > probeGapOf(maxBeatGapS) && !r.frozen.some(([ft, fl]) => ft < t + len && ft + fl > t)));
  if (r.longestFrozenS > maxFrozenS) fails.push(`still ${r.longestFrozenS}s > ${maxFrozenS}s${frozen.length ? `: ${frozen.slice(0, 3).join(', ')}` : ''}`);
  // Stills samples a quick render; the draft has measured up to 0.8 s longer on the same storyboard, so Stills holds a
  // margin: a storyboard that passes here passes at Render (a render failure means this gate was too loose).
  const probeGap = probeGapOf(maxBeatGapS);
  if (r.longestGapS > probeGap) fails.push(`gap ${r.longestGapS}s > ${probeGap}s (Stills margin under ${maxBeatGapS}s)${gaps.length ? `: ${gaps.slice(0, 3).join(', ')}` : ''}`);
  const instruction = [
    'A quick render of the video (measured like the draft) misses the visual standard\'s pace.',
    frozen.length ? `The picture holds completely still for over ${maxFrozenS}s in: ${list(frozen, 20)}. Give it real content that moves: a build, a counter that counts, an object that travels. Never a pulse or a camera zoom just to move.` : '',
    gaps.length ? `No new visual beat for over ${maxBeatGapS}s in: ${list(gaps, 20)}. Add beats tied to narration markers ({#name} + *At props) so a new element, label or change appears at least every ${maxBeatGapS}s, or split the scene.` : '',
    busy.length ? `In ${list(busy, 20)} the picture never settles (a loop, a buzz, a drift or a counter running the whole time), so no move stands out from the motion around it and the measure finds no beat: keep continuous motion under about 1 s, let the picture rest between moves, and make each beat one clear change on its word.` : '',
    'A move that changes under about 1% of the frame (a small sign on a small object) reads as still: make the key object big (25-40% of the frame) so its moves show.',
    'Times are from the start of the video in this language. Do not change the narration.',
    // 13 Dec reel loop: fixes to the named scenes left other scenes still, and Stills failed again three times running.
    `Before you finish, run \`vp stills <video>\` yourself (the same quick render this gate measures) and repeat until it reports no pace failure anywhere in the video, not only in the scenes named here.`,
  ].filter(Boolean).join(' ');
  const named = [...new Set([...r.frozen, ...r.gaps].map(([t]) => sceneAt(t)).filter((x) => x !== '?'))];
  return {at: 'stills', lang, ok: fails.length === 0, fails, estimated: false, fix: fails.length ? {step: 'visuals', instruction} : null, ...(fails.length && named.length ? {scenes: named} : {})};
};

/**
 * Visuals: the variety gate (grounds per section, layout spread, transitions, real-media share) on the storyboard.
 * Measured on the file the Visuals step wrote, so it blocks: a video that looks the same throughout goes back to
 * Visuals with every failure and the library to pick from.
 */
export const varietyGate = (r: {ok: boolean; skipped: boolean; fails: string[]; advice?: string[]}, catalogue?: string, summary?: string): GateCheck => ({
  at: 'visuals', ...(summary || r.advice?.length ? {summary: [summary, r.advice?.length ? `advice for the reviewer (not blocking): ${r.advice.join('; ')}` : ''].filter(Boolean).join(' · ')} : {}), ok: r.ok || r.skipped, estimated: false, fails: r.skipped ? [] : r.fails,
  fix: r.ok || r.skipped ? null : {step: 'visuals', instruction: `The storyboard fails the variety gate (docs/standard.md §10). Change grounds, layouts and media, not the narration:\n${r.fails.map((f) => `- ${f}`).join('\n')}\nRun \`vp variety <video>\` until it passes.${catalogue ? `\n\n${catalogue}` : ''}`},
});

/**
 * Visuals: every media file the storyboard names exists and has an ok licence record (vp media check). Missing or
 * blocked files go back to Visuals; a file that needs a person (people, logos, share-alike) is not something a step
 * can fix, so it fails with advice and no fix: Autopilot pauses for the owner.
 */
export const mediaGate = (r: {ok: boolean; needsPerson: boolean; items: {path: string; status: string; reasons: string[]}[]}): GateCheck => {
  const bad = r.items.filter((i) => !['ok', 'pause'].includes(i.status));
  const pause = r.items.filter((i) => i.status === 'pause');
  return {
    at: 'visuals', ok: r.ok && !r.needsPerson, estimated: false,
    fails: [...bad.map((i) => `${i.path}: ${i.status}${i.reasons.length ? ` (${i.reasons[0]})` : ''}`), ...pause.map((i) => `${i.path}: needs a person (${i.reasons[0] ?? 'check'})`)],
    // Files that need a person: Visuals first tries a cleared swap that shows the same thing (the loop runs unattended);
    // only a file it cannot replace waits for the owner's `vp media clear`.
    fix: bad.length ? {step: 'visuals', instruction: `Media the storyboard uses is missing or not licensed for this channel:\n${bad.map((i) => `- ${i.path}: ${i.status}: ${i.reasons.join('; ')}`).join('\n')}\nFetch it with \`vp media search\` + \`vp media get\` (writes the licence record), record files you have with \`vp media add\`, or swap the file. Never use NC, ND, editorial or unknown licences.`}
      : pause.length ? {step: 'visuals', instruction: `These files need a person to clear them before they can be used:\n${pause.map((i) => `- ${i.path}: ${i.reasons.join('; ') || 'check'}`).join('\n')}\nSwap each for a file that shows the same thing and needs no clearance (\`vp media search\` + \`vp media get\`: public domain, CC0 or CC BY; no recognisable people, no logos as the subject, no share-alike), or show that moment another way. Keep a file only if nothing else can show it: the owner then clears it.`}
      : null,
    advice: pause.length ? `Check ${pause.map((i) => i.path).join(', ')}, then \`vp media clear <file> --by <name>\`` : undefined,
  };
};

/** Media: the shot list covers the video (vp media shots). Fails back to the Media step with every gap named. */
export const shotsGate = (r: {ok: boolean; fails: string[]} | null): GateCheck => r
  ? {at: 'media', ok: r.ok, fails: r.fails, estimated: false,
    fix: r.ok ? null : {step: 'media', instruction: `The shot list misses the Media step's gate:\n${r.fails.map((f) => `- ${f}`).join('\n')}\nFind more with \`vp media search\` + \`vp media get\`, screens with \`vp media capture\`, cutouts with \`vp media cutout\`, then run \`vp media shots <video>\` until it passes and \`vp media sheet <video>\`.`}}
  : {at: 'media', ok: false, fails: ['no media/shots.json yet'], estimated: false, fix: {step: 'media', instruction: 'Write videos/<slug>/media/shots.json (see the video-media skill), then run vp media shots <video>.'}};

/** Visuals: every image the storyboard shows was checked against its own scene (src/media/shots.ts checkFit). */
export const fitGate = (r: {ok: boolean; fails: string[]; scenes: string[]}): GateCheck => ({
  at: 'visuals', ok: r.ok, fails: r.fails, estimated: false,
  fix: r.ok ? null : {step: 'visuals', instruction: `The fit pass is not done for these scenes:\n${r.fails.map((f) => `- ${f}`).join('\n')}\nFor each: open the image next to the scene's line and layout. If it plainly shows what the line says, record it in media/shots.json under that scene's shot as checks: [{file, score 0-10, why}]. If not (score under 6), search for that scene (\`vp media search\`, \`vp media capture\`, \`vp media cutout\`), check 2-3 candidates, place the best, or drop the image and draw the scene.`},
  ...(r.scenes.length ? {scenes: r.scenes} : {}),
});

/** Cast and acts (meaning-driven motion) checked against the voice timing: see engine/stage.ts checkActs. */
export const actsGate = (r: {ok: boolean; fails: string[]; warnings: string[]; scenes: string[]; runs: number; acts: number}, estimated: boolean): GateCheck => ({
  at: 'visuals', ok: r.ok, fails: r.fails, estimated,
  fix: r.ok ? null : {step: 'visuals', instruction: `The storyboard's cast and acts do not line up with the narration (skills/video-visuals/meaning.md):\n${r.fails.map((f) => `- ${f}`).join('\n')}`},
  summary: `${r.acts} acts in ${r.runs} run${r.runs === 1 ? '' : 's'}${r.warnings.length ? `; ${r.warnings.join('; ')}` : ''}`,
  ...(r.ok ? {} : {scenes: r.scenes}),
});

/**
 * Watch (between Stills and Render): a blind panel watched each section (vp watch-gate -> watch.json). A section whose
 * median `explains` or overall is under standard.watch goes back to Visuals with the scenes it covers and the faults
 * the reviewers named, so the fix is scoped to those scenes. Measured, so it blocks once the fixes are spent.
 */
export const watchGate = (r: WatchResult): GateCheck => {
  const lang = r.lang;
  if (r.skipped) return {at: 'watch', lang, ok: true, fails: [], estimated: false, fix: null};
  const t = r.target;
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const bad = r.sections.filter((x) => !x.pass);
  const fails = bad.map((x) => `${x.scenes.join(', ')}: explains ${x.scores.explains}, overall ${x.overall} (target ${t.explains} / ${t.overall})`);
  const instruction = bad.length ? [
    `A blind panel of ${t.panel} reviewers watched each section of the ${lang} video (frames 4 a second, with the narration and its times) and judged whether the motion explains what the voice says, when it says it. ${bad.length} section${bad.length > 1 ? 's' : ''} fall short (target: median explains ${t.explains} and overall ${t.overall} of 10):`,
    ...bad.map((x) => `- Scenes ${x.scenes.join(', ')} (${clock(x.from)}-${clock(x.to)}; times below are from the section's start): explains ${x.scores.explains}, sync ${x.scores.sync}, focus ${x.scores.focus}, continuity ${x.scores.continuity}, calm ${x.scores.calm}.${x.faults.length ? ` Faults the reviewers named: ${x.faults.join('; ')}.` : ''}`),
    `What the scores mean: explains: ${WATCH_RUBRIC.explains} sync: ${WATCH_RUBRIC.sync} calm: ${WATCH_RUBRIC.calm}`,
    'Fix the motion in these scenes of storyboard.json so each line is acted out on its stressed word (motion.beats with what each beat means, tied to narration markers), one main move at a time, the same objects carried across cuts. Remove motion that means nothing. Do not change the narration.',
  ].join('\n') : '';
  return {at: 'watch', lang, ok: !bad.length, fails, estimated: false, fix: bad.length ? {step: 'visuals', instruction} : null, ...(bad.length ? {scenes: [...new Set(bad.flatMap((x) => x.scenes))]} : {})};
};

/**
 * Text on the stills, before the render: small text, text layers and collisions (the film checks, src/standard/film.ts
 * textChecks) read off each scene's settled middle still. The draft would fail the same checks, so they are fixed at
 * Visuals while that is cheap. `shots` maps a still's video time to its scene, so the fix names scenes.
 */
export const stillsTextGate = (checks: {key: string; label: string; ok: boolean; fix: string; value: unknown; want: string}[], shots: {t: number; id: string}[], lang?: string): GateCheck => {
  const bad = checks.filter((c) => !c.ok);
  const fails = bad.map((c) => `${c.label}: ${c.value} (want ${c.want})`);
  const mmss = (t: number) => { const s = Math.round(t); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const named = [...new Set(shots.filter((s) => bad.some((c) => c.fix.includes(mmss(s.t)))).map((s) => s.id))];
  const instruction = `Text on the stills fails the film standard (the draft fails it too):\n${bad.map((c) => `- ${c.fix}`).join('\n')}\n`
    + `Times are the video time of each scene's settled still: ${shots.map((s) => `${s.id} ${mmss(s.t)}`).join(', ')}.\n`
    + 'Keep one keyword or heading plus labels on the object, each 3%+ of the frame height; the voice carries the rest. A page screenshot counts too: crop it to the one line you quote and show that line big. Run `vp stills <video>` yourself until the text checks pass.';
  return {at: 'stills', lang, ok: fails.length === 0, fails, estimated: false, fix: fails.length ? {step: 'visuals', instruction} : null, ...(fails.length && named.length ? {scenes: named} : {})};
};

/**
 * New pictures a minute, before the render: the film measure (a frame that differs from the second before by more than
 * 25 levels on average, src/standard/film.ts) on Stills' quick render. Both test reels of the 14 Dec loop measured
 * 5-6.6 a minute on the draft (want 7-16 at the time) and every critic named the long holds; nothing caught it
 * before the render. The longest holds name their scenes.
 */
export const newPicturesGate = (p: {bigChangesPerMin: number; seconds: number; bigAt: number[]}, lim: {minBigChangesPerMin: number; maxBigChangesPerMin: number},
  plan: {fps: number; scenes: {id: string; from: number; durationInFrames: number}[]}, lang?: string): GateCheck => {
  const v = p.bigChangesPerMin;
  const low = v < lim.minBigChangesPerMin, high = v > lim.maxBigChangesPerMin;
  // A hold can span several scenes (cuts on one ground that change too little of the frame): name every scene in it.
  const scenesIn = (t: number, len: number) => plan.scenes.filter((x) => x.from < (t + len) * plan.fps && x.from + x.durationInFrames > t * plan.fps).map((x) => x.id);
  const sceneAt = (t: number, len = 0) => scenesIn(t, len).join('+') || '?';
  const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const marks = [0, ...p.bigAt, p.seconds];
  const holds = marks.slice(1).map((b, i) => ({t: marks[i], len: b - marks[i]})).sort((a, b) => b.len - a.len).filter((h) => h.len >= 8).slice(0, 5);
  const named = [...new Set(holds.flatMap((h) => scenesIn(h.t, h.len)))];
  const fails = low || high ? [`new pictures ${v} a minute, want ${lim.minBigChangesPerMin}-${lim.maxBigChangesPerMin}${low && holds.length ? `: longest holds ${holds.map((h) => `${sceneAt(h.t, h.len)} at ${clock(h.t)} (${h.len}s)`).join(', ')}` : ''}`] : [];
  const instruction = low
    ? `The picture changes too rarely: ${v} new pictures a minute (want ${lim.minBigChangesPerMin}+). A new picture is a change most of the frame shows: a cut to a new object, a real photo or cutout arriving big, the scene turning into its next idea. Small builds inside one picture do not count, and neither does a cut to a scene that looks like the last one (same layout, same place in the frame): a hold that names several scenes means those cuts change too little of the frame. ${holds.length ? `Longest holds: ${holds.map((h) => `${sceneAt(h.t, h.len)} at ${clock(h.t)} (${h.len}s)`).join(', ')}. ` : ''}Give each spoken idea its own picture: split a long scene, or bring in the next object at full size on its word. Do not change the narration. Run \`vp stills <video>\` until it passes.`
    : 'The picture changes too often: let one picture build across several lines instead of cutting on every phrase. Run `vp stills <video>` until it passes.';
  return {at: 'stills', lang, ok: fails.length === 0, fails, estimated: false, fix: fails.length ? {step: 'visuals', instruction} : null, ...(fails.length && named.length ? {scenes: named} : {})};
};

/**
 * Real media shown big, before the render: the share of each scene's settled frame that real media covers (measured by
 * rendering the still again with every media file inverted: the pixels that change are media), against the film limits.
 * Critics scored real media 3-5/10 on both test reels: the photos were small cards, often grey, never the picture.
 */
export const heroMediaGate = (areas: {id: string; area: number; media: number}[], lim: {heroMediaArea?: number | null; minHeroMediaShare?: number | null}, lang?: string): GateCheck => {
  const min = lim.heroMediaArea ?? 0, share = lim.minHeroMediaShare ?? 0;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const hero = areas.filter((a) => a.area >= min);
  const need = Math.max(1, Math.ceil(areas.length * share));
  const small = areas.filter((a) => a.media > 0 && a.area < min).sort((a, b) => b.area - a.area);
  const ok = !min || !share || hero.length >= need;
  const fails = ok ? [] : [`real media big (${pct(min)}+ of the frame) in ${hero.length} of ${areas.length} scenes, need ${need}${small.length ? `: small in ${small.map((a) => `${a.id} (${pct(a.area)})`).join(', ')}` : ''}`];
  const instruction = `Real objects are the picture in the reference (a photoreal engine cutout, a chip), not small cards beside a drawing. Real media covers ${pct(min)}+ of the frame in only ${hero.length} of ${areas.length} scenes (need ${need}). ${small.length ? `It is there but small in ${small.map((a) => `${a.id} (${pct(a.area)})`).join(', ')}: make it the scene's main object, big and in colour, with a soft shadow; let the drawing build on or around it. ` : ''}${areas.length - hero.length - small.length > 0 ? 'Scenes with no real media: give the key ones a real object (vp media search; a cutout of the thing the narration names). ' : ''}Keep the narration. Run \`vp stills <video>\` until it passes.`;
  const named = [...small.map((a) => a.id), ...areas.filter((a) => !a.media).map((a) => a.id)].slice(0, Math.max(need - hero.length, 1) + 2);
  return {at: 'stills', lang, ok, fails, estimated: false, fix: ok ? null : {step: 'visuals', instruction}, ...(ok ? {} : {scenes: named})};
};

/**
 * Story gate, at Script (14 Dec 2026). Two reviews of the test reels agreed the gap to the reference is story, not
 * pictures: one question, one running example that returns, a payoff, and few numbers. script.md carries a Story block:
 *   ## Story
 *   - Question: ...   - Wrong intuition: ...   - Running example: ...   - Reveal: ...   - Payoff: ...
 * Checked: every field filled; the running example named in the first beat and in the last; at most STORY.maxNumbers
 * distinct numbers spoken (or STORY.numbersPerMin a minute in longer videos).
 * Since 14 Dec 2026 (mystery framing) the block also names the Character (present throughout, named in the first and
 * last beat) and the Clues path; the craft rules and the blind story critic stay guidance in skills/video-script.
 */
export const STORY = {fields: ['Question', 'Character', 'Wrong intuition', 'Running example', 'Clues', 'Reveal', 'Payoff'], maxNumbers: 3, numbersPerMin: 2, wpm: 155} as const;
export const storyGate = (script: string | undefined, beats: {id: string; narration: string}[]): GateCheck => {
  const fails: string[] = [];
  const block = script?.match(/^##+\s*Story\b[^\n]*\n([\s\S]*?)(?=^##\s|(?![\s\S]))/m)?.[1] ?? '';
  const field = (name: string) => block.match(new RegExp(`^\\s*[-*]?\\s*\\**${name}\\**\\s*:\\s*(.+)$`, 'im'))?.[1]?.trim() ?? '';
  if (!block) fails.push('script.md has no "## Story" block (question, wrong intuition, running example, reveal, payoff)');
  else { const empty = STORY.fields.filter((f) => !field(f)); if (empty.length) fails.push(`Story block is missing: ${empty.join(', ')}`); }
  const spoken = beats.map((b) => b.narration.replace(/\{#[^}]*\}/g, ''));
  const ex = field('Running example');
  if (ex && spoken.length > 1) {
    const words = ex.toLowerCase().match(/[a-z][a-z'-]{3,}/g) ?? [];
    const has = (t: string) => words.some((w) => t.toLowerCase().includes(w.replace(/s$/, '')));
    const missing = [!has(spoken[0]) ? `the first beat (${beats[0].id})` : '', !has(spoken[spoken.length - 1]) ? `the last beat (${beats[beats.length - 1].id})` : ''].filter(Boolean);
    if (missing.length) fails.push(`the running example ("${ex}") is not named in ${missing.join(' or ')}: open on it and pay off on it`);
  }
  // The character: their name (the first capitalised word of the field, or "you") opens and closes the story.
  const who = field('Character').match(/\b(you|[A-Z][a-z]{2,})\b/)?.[1];
  if (who && spoken.length > 1) {
    const has = (t: string) => new RegExp(`\\b${who}\\b`, 'i').test(t);
    const missing = [!has(spoken[0]) ? `the first beat (${beats[0].id})` : '', !has(spoken[spoken.length - 1]) ? `the last beat (${beats[beats.length - 1].id})` : ''].filter(Boolean);
    if (missing.length) fails.push(`the character ("${who}") is not in ${missing.join(' or ')}: they bring the puzzle and they close it`);
  }
  const text = spoken.join(' ');
  const minutes = (text.split(/\s+/).filter(Boolean).length) / STORY.wpm;
  const limit = Math.max(STORY.maxNumbers, Math.round(minutes * STORY.numbersPerMin));
  const nums = [...new Set((text.match(/\d[\d,.]*\d|\d/g) ?? []).map((n) => n.replace(/[,.]$/, '')))];
  if (nums.length > limit) fails.push(`${nums.length} different numbers spoken (${nums.slice(0, 12).join(', ')}${nums.length > 12 ? ', ...' : ''}), max ${limit}: keep the ones the answer needs, say the rest as words ("about a million", "decades")`);
  return {at: 'script', ok: !fails.length, fails, estimated: false,
    fix: fails.length ? {step: 'script', instruction: `The script fails the story gate (skills/video-script, "Story"):\n${fails.map((f) => `- ${f}`).join('\n')}\nA puzzle the viewer has felt, one character with a problem and one running example named in the first and last beat, clue → wrong guess → shown test → answer, and a payoff that answers the question on the same example, then the recap and an at-home test (skills/video-script, "Mystery framing"). Cut every beat that does not serve the question (history, side facts) unless it is the answer. Rewrite script.md and beats.md together.`} : null};
};
