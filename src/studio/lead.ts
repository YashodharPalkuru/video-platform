/**
 * The video lead: one persistent Claude session per video. Three levels, like a team:
 *   studio chat (orchestrator, all videos) → video lead (one per video, remembers) → step workers (fresh, one per run)
 *
 * The lead holds the video's decisions, the owner's feedback and a compact set of notes. Before Autopilot runs a
 * Claude step it asks the lead for a brief; the worker (a fresh `claude -p`) does the heavy work with that brief and
 * reports back with its final summary; the lead then checks the result against the step's gate (the review run
 * Autopilot already uses) and updates its notes. The lead reads summaries, never raw logs, so its context stays small.
 *
 * Session: a fixed id per video (claude --session-id on the first run, --resume after; code.claude.com/docs/en/cli-reference).
 * The executor (cli/queue-exec.ts) picks the flag at start time from a marker file, so two lead runs queued together
 * both work. Lead runs share one queue slot per video (lead-<slug>, limit 1): one session never runs twice at once.
 * When the lead's context grows past LEAD_MAX_CONTEXT it starts a new session seeded with its notes.
 *
 * Pure functions (tested in test/studio-lead.test.ts). State: <out>/studio/lead/<slug>.json.
 */
import {randomUUID} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import type {LeadState, RunState} from './api-types';
import {writeJson} from './review';
import {SCENES_FIELD, adviceNote} from './claude';
import {scopedReviewNote} from './scope';

export type {LeadState} from './api-types';

/** Context size (tokens) after which the lead hands over to a fresh session seeded with its notes. */
export const LEAD_MAX_CONTEXT = 120_000;
export const NOTES_MAX = 2400;
/** Queue job args: replaced by the executor with --session-id or --resume. */
export const LEAD_SESSION_ARG = '@lead-session';
/** Run key prefix of a brief (the review keeps Autopilot's own "review:<step>" key). */
export const BRIEF_PREFIX = 'lead:';

export const leadSlot = (slug: string) => `lead-${slug}`.replace(/[^\w.-]/g, '-');
export const newLead = (slug: string, now = new Date().toISOString()): LeadState =>
  ({version: 1, slug, session: randomUUID(), startedAt: now, notes: '', rollovers: 0});

/** Lead state files: <out>/studio/lead/<slug>.json, plus a marker per session once it exists in Claude Code. */
export class LeadStore {
  constructor(private dir: string) {}
  file = (slug: string) => join(this.dir, `${slug}.json`);
  marker = (s: LeadState) => join(this.dir, `${s.slug}.${s.session}.started`);
  get(slug: string): LeadState | null { try { return JSON.parse(readFileSync(this.file(slug), 'utf8')); } catch { return null; } }
  ensure(slug: string): LeadState { return this.get(slug) ?? this.save(newLead(slug)); }
  save(s: LeadState) { mkdirSync(this.dir, {recursive: true}); writeJson(this.file(s.slug), s); return s; }
  started = (s: LeadState) => existsSync(this.marker(s));
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

const ROLE = (slug: string) => `You are the video lead for the video "${slug}": the one Claude session that stays with this video from topic to draft. Step workers (fresh Claude runs) do the heavy work; you brief them and check what they made. Keep what matters: the owner's decisions and feedback, what each step settled, what went wrong and why. You do not edit files and you do not run steps.`;

const notesBlock = (notes: string, started: boolean) => notes
  ? `${started ? 'Your notes so far' : 'You are taking over as lead from an earlier session. Its notes'} (keep them true and short):\n${notes}`
  : 'You have no notes yet: this is the start of the video.';

const NOTES_RULE = `"notes": your updated notes for this video, at most ${NOTES_MAX} characters: decisions that bind later steps, owner feedback, settled facts and numbers, open risks. Replace, don't append history.`;

export type BriefInput = {later?: string[]; slug: string; videosDir: string; step: {id: string; name: string; gate: string; skill?: string}; langs: string[]; notes: string; started: boolean; instruction?: string; why?: string; tries: number};
/** The lead writes the brief a worker gets for one step. */
export const briefPrompt = (i: BriefInput) => [
  ROLE(i.slug),
  notesBlock(i.notes, i.started),
  `Next: the "${i.step.name}" step${i.step.skill ? ` (skill ${i.step.skill})` : ''} for languages ${i.langs.join(', ')}. The owner checks: ${i.step.gate}. Video folder: ${i.videosDir}/${i.slug}/ (read what you need; the worker reads it too).`,
  i.why ? `Why it runs now: ${i.why}${i.tries ? ` (run ${i.tries + 1} of this step)` : ''}.` : '',
  i.later?.length ? `Only this step: these come later and are not the worker's to do (${i.later.join(', ')}).` : '',
  i.instruction ? `Autopilot sends it with this instruction (the worker gets it as well):\n${clip(i.instruction, 2000)}` : '',
  [
    'Write the brief for the worker: a fresh Claude run that knows nothing of this video beyond the files and your brief.',
    '- What this step must achieve for this video, and the decisions it must respect (with file names).',
    '- What went wrong before and how to avoid it, if anything did.',
    '- At most 250 words. No greetings, no restating the skill.',
    `End with exactly one line of JSON and nothing after it: {${NOTES_RULE}}`,
  ].join('\n'),
].filter(Boolean).join('\n\n');

export type LeadReviewInput = {later?: string[]; slug: string; videosDir: string; step: {id: string; name: string; gate: string; skill?: string}; langs: string[]; notes: string; started: boolean; files: string[]; report?: string; scenes?: string[]; advice?: string[]};
/** The lead checks a worker's result (Autopilot's review run, with the lead's memory). Same verdict line as reviewPrompt. */
export const leadReviewPrompt = (i: LeadReviewInput) => [
  ROLE(i.slug),
  notesBlock(i.notes, i.started),
  `The worker finished the "${i.step.name}" step. Check it before the video moves on, standing in for the owner. The owner checks: ${i.step.gate}.`,
  i.step.skill ? `The ${i.step.skill} skill made it; its quality checklist and the channel's playbook/ and lessons/ are the bar.` : '',
  i.later?.length ? `Judge only this step's own work. Never require what later steps do (${i.later.join(', ')}).` : '',
  i.report ? `The worker's report:\n${clip(i.report, 2500)}` : 'The worker left no report.',
  `Files to read: ${i.files.join(', ') || '(none listed: look in the video folder)'}. Languages: ${i.langs.join(', ')}. Video folder: ${i.videosDir}/${i.slug}/.`,
  i.scenes?.length ? scopedReviewNote(i.scenes) : '',
  adviceNote(i.advice),
  'Be strict about facts, clarity, the channel rules and your notes (an earlier decision the worker ignored is a fail); do not ask for taste changes. Approve when an owner would reasonably approve. Do not edit any file. Do not ask questions.',
  `End your answer with exactly one line of JSON and nothing after it: {"approve": true or false, "reason": "one sentence the owner reads", "fix": "if not approved: the concrete changes to make, as an instruction to the step"${SCENES_FIELD(i.step.id)}, ${NOTES_RULE}}`,
].filter(Boolean).join('\n\n');

/** The last JSON object in a lead answer that has `key` (braces inside strings are fine: JSON.parse decides). */
const lastJson = (text: string, key: string): {obj: Record<string, unknown>; start: number} | null => {
  for (let end = text.lastIndexOf('}'); end >= 0; end = text.lastIndexOf('}', end - 1)) {
    for (let start = text.lastIndexOf('{', end); start >= 0; start = text.lastIndexOf('{', start - 1)) {
      const chunk = text.slice(start, end + 1);
      if (!chunk.includes(`"${key}"`)) continue;
      try { const j = JSON.parse(chunk); if (j && typeof j === 'object' && key in j) return {obj: j, start}; } catch { /* widen */ }
    }
  }
  return null;
};

/** Brief text (before the JSON line) and the lead's updated notes. */
export const parseBrief = (text?: string): {brief: string; notes?: string} => {
  if (!text) return {brief: ''};
  const j = lastJson(text, 'notes');
  return {brief: (j ? text.slice(0, j.start) : text).trim().slice(0, 4000), notes: j && typeof j.obj.notes === 'string' ? j.obj.notes.slice(0, NOTES_MAX) : undefined};
};
export const parseNotes = (text?: string): string | undefined => (text ? parseBrief(text).notes : undefined);

/** A lead run: its brief ("lead:<step>") or its check ("review:<step>" made by the lead). */
export const isLeadRun = (r: RunState) => r.step.startsWith(BRIEF_PREFIX) || (r.step.startsWith('review:') && /^Lead /.test(r.label));

/**
 * Bring the lead up to date with its finished runs: newest notes, context size, and a fresh session when the context
 * is too big (notes carry over). Returns the new state, or null when nothing changed.
 */
export const syncLead = (s: LeadState, runs: RunState[], now = new Date().toISOString()): LeadState | null => {
  const since = s.sessionAt ?? s.startedAt;
  const done = runs.filter((r) => isLeadRun(r) && r.status === 'done' && (r.endedAt ?? '') > since).sort((a, b) => (a.endedAt ?? '') < (b.endedAt ?? '') ? 1 : -1);
  const last = done[0];
  if (!last || last.id === s.lastRun) return null;
  const next: LeadState = {...s, lastRun: last.id, turns: (s.turns ?? 0) + 1, ...(last.contextTokens ? {contextTokens: last.contextTokens} : {})};
  const notes = parseNotes(last.result);
  if (notes) { next.notes = notes; next.notesAt = last.endedAt ?? now; }
  if ((next.contextTokens ?? 0) > LEAD_MAX_CONTEXT) {
    next.previous = [...(s.previous ?? []), s.session].slice(-5);
    next.session = randomUUID(); next.sessionAt = now; next.rollovers = (s.rollovers ?? 0) + 1; next.contextTokens = 0; delete next.lastRun;
  }
  return next;
};

/** Session flags for a lead run, decided when it starts: --session-id the first time, --resume after. */
export const leadSessionArgs = (session: string, started: boolean) => (started ? ['--resume', session] : ['--session-id', session]);
/** Replace the placeholder triple [LEAD_SESSION_ARG, session, markerFile] in queued args. */
export const resolveLeadArgs = (args: string[], exists: (f: string) => boolean): {args: string[]; session?: string; marker?: string} => {
  const i = args.indexOf(LEAD_SESSION_ARG);
  if (i < 0) return {args};
  const [session, marker] = [args[i + 1], args[i + 2]];
  return {args: [...args.slice(0, i), ...leadSessionArgs(session, exists(marker)), ...args.slice(i + 3)], session, marker};
};
