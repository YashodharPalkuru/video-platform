/**
 * The studio's own end-to-end test (`vp studio test`, cli/studio-test.ts): a short video made through the studio's
 * chat, once per agent, on a copy of a channel. This file is the part without side effects on disk or processes: what
 * the stand-in owner answers, and what counts as working. It never picks anything paid and never publishes.
 */
import {HARNESS_STEPS} from '../explainer/harness-step';
import type {ChatBlock, ChatMessage, PickOption, VideoView} from './api-types';

export const TEST_STEPS = HARNESS_STEPS;
/** Steps a test video may not need: held to the harness only when the video went through them. Topic never is: the test gives it. */
const IF_USED: Partial<Record<string, (v: Seen, f: Facts) => boolean>> = {
  topic: () => false,
  look: (v) => v.chat.messages.some((m) => m.blocks?.some((b) => b.kind === 'pick' && b.step === 'look')),
  // The Scenes step plans scene code: a shot from the style library has none.
  scenes: (_v, f) => f.ownScenes,
};
export const FREE_VOICE = 'mac-draft';
export const TEST_TOPIC = 'Why a metal spoon feels colder than a wooden spoon in the same room';
export const testBrief = (topic: string) => `${topic}. A 25 second video: 4 or 5 short shots, about 60 words in all.`;
export const TEST_NOTES = 'This is a test of the studio, nobody will publish it. Voice: the free draft voice (this Mac) only. Soundtrack: none. At most 2 painted images; no 3D. Build the final video. After the review: no audit, 1 thumbnail is enough, then show the publish card. Then cut one Short (the whole video may be it) and stop.';

/** `claude` = the plan's default model; anything else is a model value as Settings writes it ("codex", "agy", "codex:<model>"). */
export const testLeads = (list = 'claude,codex,agy') => [...new Set(list.split(',').map((s) => s.trim()).filter(Boolean))].map((name) => ({name, lead: name === 'claude' ? 'account' : name}));

type Card = Extract<ChatBlock, {kind: 'pick'}>;
export type Move =
  | {do: 'wait'}
  | {do: 'pick'; message: string; block: number; option: PickOption; step?: string}
  | {do: 'say'; text: string}
  | {do: 'finish'};

const paid = (o: PickOption) => !!o.music || o.shorts === 'voice' || !!o.sample || (!!o.voice && o.voice !== FREE_VOICE);
/** What the stand-in owner picks: the free voice, approve, no audit, else the recommended free option. Undefined: every option is paid. */
export const choose = (b: Card): PickOption | undefined => {
  const free = b.options.filter((o) => !paid(o) && !o.audit);
  return free.find((o) => o.voice === FREE_VOICE) ?? free.find((o) => o.approve) ?? free.find((o) => o.audit === 0) ?? free.find((o) => o.recommended) ?? free[0];
};
/** The cards still waiting for the owner: unpicked, the latest of their step, not before a round divider. */
const openCards = (ms: ChatMessage[]) => {
  const out: {message: string; block: number; card: Card}[] = [];
  const seen = new Set<string>();
  for (let i = ms.length - 1; i >= 0 && !ms[i].round; i--) {
    for (let k = (ms[i].blocks ?? []).length - 1; k >= 0; k--) {
      const b = ms[i].blocks![k];
      if (b.kind !== 'pick') continue;
      const key = b.step ?? `${ms[i].id}/${k}`;
      if (!seen.has(key) && !b.picked) out.push({message: ms[i].id, block: k, card: b});
      seen.add(key);
    }
  }
  return out.reverse();
};

/** The next thing the stand-in owner does, from what the studio shows. */
export const nextMove = (v: Seen): Move => {
  if (v.busy || v.jobs.some((j) => j.status === 'running' || j.status === 'queued') || v.chat.messages.some((m) => m.queued)) return {do: 'wait'};
  const cards = openCards(v.chat.messages);
  // The publish card and a cut Short are the end: the owner's upload buttons, which the test never presses.
  const card = !!v.files.video && v.chat.messages.some((m) => m.blocks?.some((b) => b.kind === 'publish'));
  if (card && v.shorts.some((s) => s.file)) return {do: 'finish'};
  const c = cards[0];
  if (!c && card) return {do: 'say', text: 'I upload it later. Go on with the Shorts: one Short is enough.'};
  if (!c) return {do: 'say', text: 'Go on with the next step.'};
  const option = choose(c.card);
  return option ? {do: 'pick', message: c.message, block: c.block, option, ...(c.card.step ? {step: c.card.step} : {})}
    : {do: 'say', text: `None of these: this test uses free options only${c.card.step === 'voice' ? ` (the voice option "${FREE_VOICE}")` : ''}. Offer the card again with one.`};
};
type Seen = Pick<VideoView, 'busy' | 'jobs' | 'files' | 'chat' | 'shorts'>;

/** What the test needs of the studio, so it can be tested without one. */
export type StudioApi = {
  view: () => Promise<VideoView>;
  pick: (message: string, block: number, option: string) => Promise<unknown>;
  say: (text: string) => Promise<unknown>;
  /** The Images board: whether it waits for the owner's approval. */
  images: () => Promise<{approved: boolean; ready: boolean; shots: unknown[]}>;
  approveImages: () => Promise<unknown>;
  stop: () => Promise<unknown>;
};
export type Played = {ended: 'finished' | 'stuck' | 'timeout'; why?: string; picks: string[]; view: VideoView};
const NUDGES = 3;

/** Play the owner until the publish card and a Short are there, the video is stuck, or the time is up. */
export const play = async (api: StudioApi, o: {maxMs: number; pollMs?: number; log?: (s: string) => void; now?: () => number; sleep?: (ms: number) => Promise<void>}): Promise<Played> => {
  const now = o.now ?? Date.now, sleep = o.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const end = now() + o.maxMs, picks: string[] = [];
  let nudges = 0, calm = 0;
  // The studio shows a video's last 12 jobs; the verdict needs them all.
  const jobs = new Map<string, VideoView['jobs'][number]>();
  for (;;) {
    const now12 = await api.view();
    for (const j of now12.jobs) jobs.set(j.id, j);
    const view = {...now12, jobs: [...jobs.values()]};
    const move = nextMove(now12);
    // Between a job's end and the lead waking up the studio looks idle for a moment: act only when it stays so.
    calm = move.do === 'wait' ? 0 : calm + 1;
    if (move.do === 'finish' && calm > 1) return {ended: 'finished', picks, view};
    if (now() > end) { await api.stop().catch(() => undefined); return {ended: 'timeout', why: `not finished after ${Math.round(o.maxMs / 60e3)} minutes`, picks, view}; }
    if (calm > 1) {
      calm = 0;
      if (move.do === 'pick') {
        nudges = 0;
        picks.push(`${move.step ?? 'pick'}: ${move.option.title}`);
        o.log?.(`  ${move.step ?? 'pick'}: ${move.option.title}`);
        await api.pick(move.message, move.block, move.option.id);
      } else if (move.do === 'say') {
        const b = await api.images();
        if (b.shots.length && b.ready && !b.approved && view.steps.some((s) => s.id === 'images' && s.state === 'now')) {
          nudges = 0;
          picks.push('images: all approved');
          o.log?.('  images: all approved');
          await api.approveImages();
        } else if (nudges++ >= NUDGES) {
          const last = [...view.chat.messages].reverse().find((m) => m.role === 'claude');
          return {ended: 'stuck', why: `the lead stopped without a card or a job: "${(last?.text ?? '').slice(0, 300)}"`, picks, view};
        } else { o.log?.(`  said: ${move.text}`); await api.say(move.text); }
      }
    }
    await sleep(o.pollMs ?? 5000);
  }
};

export type Facts = {
  /** The final video as ffprobe reads it. */
  video?: {seconds: number; width?: number; height?: number; audio: boolean};
  /** `vp explainer check` and `vp qa`: their problems. */
  check: string[]; qa: string[];
  /** Voice, music or image providers charged during the run (the copy's own ledger). */
  charged: string[];
  /** Whether a shot renders a scene written for this video (not one from the style library). */
  ownScenes: boolean;
};
export type Verdict = {name: string; ok: boolean; problems: string[]; notes: string[]; minutes: number; picks: string[]; seconds?: number; harness: string[]};

/** What counts as working: the whole flow ended by itself with a real video, each harness step ran through the harness, nothing was paid. */
export const judge = (name: string, p: Played, f: Facts, o: {minutes: number; steps: readonly string[]}): Verdict => {
  const problems: string[] = [], notes: string[] = [];
  if (p.ended !== 'finished') problems.push(p.why ?? p.ended);
  if (!f.video) problems.push('no final video');
  else {
    if (!f.video.audio) problems.push('the video has no sound');
    if (f.video.seconds < 12 || f.video.seconds > 75) problems.push(`the video is ${Math.round(f.video.seconds)} s long (asked for about 25)`);
  }
  const jobs = p.view.jobs.map((j) => ({...j, step: j.label.match(/^(\w+) via the harness$/)?.[1].toLowerCase()}));
  const harness = o.steps.filter((s) => jobs.some((j) => j.step === s && j.status === 'done'));
  for (const s of o.steps) if (!harness.includes(s) && (IF_USED[s]?.(p.view, f) ?? true)) problems.push(`${s} did not run through the harness`);
  const refused = p.view.chat.messages.flatMap((m) => m.trail ?? []).find((t) => t.startsWith('Harness tools not added'));
  if (refused) problems.push(refused);
  // A job that failed and then worked is the flow healing itself: worth a look, not a failure.
  for (const j of p.view.jobs) if (j.status === 'failed') (p.view.jobs.some((x) => x.label === j.label && x.status === 'done') ? notes : problems).push(`${j.label} failed${j.code != null ? ` (exit ${j.code})` : ''}`);
  for (const c of f.charged) problems.push(`charged: ${c}`);
  for (const c of f.check) problems.push(`check: ${c}`);
  for (const q of f.qa) notes.push(`qa: ${q}`);
  return {name, ok: !problems.length, problems, notes, minutes: Math.round(o.minutes * 10) / 10, picks: p.picks, harness, ...(f.video ? {seconds: Math.round(f.video.seconds * 10) / 10} : {})};
};

export const report = (vs: Verdict[]) => vs.map((v) => [
  `${v.ok ? 'PASS' : 'FAIL'}  ${v.name}  ${v.minutes} min${v.seconds ? `, ${v.seconds} s video` : ''}${v.harness.length ? `, harness: ${v.harness.join(', ')}` : ''}`,
  ...v.problems.map((p) => `      problem: ${p}`), ...v.notes.map((n) => `      note: ${n}`)].join('\n')).join('\n');
