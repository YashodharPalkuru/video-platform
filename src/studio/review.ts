/**
 * Review records the studio app writes and the skills read: the repo files are the contract.
 *   videos/<slug>/approvals.json   per step and per scene: approved | changes, with a fingerprint of what was approved
 *   videos/<slug>/comments.json    the owner's comments (per step, scene, language or video time); skills address them
 * Pure helpers here (tested in test/studio.test.ts); file IO in the server.
 */
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, statSync, writeFileSync, renameSync} from 'node:fs';
import {z} from 'zod';

export const Decision = z.object({
  status: z.enum(['approved', 'changes']),
  at: z.string(),
  by: z.string().default('owner'),
  /** Fingerprint of the step's outputs (or the scene's content) when decided. A different fingerprint now = stale. */
  fingerprint: z.string().optional(),
  note: z.string().optional(),
});
export type Decision = z.infer<typeof Decision>;

export const Approvals = z.object({
  version: z.literal(1).default(1),
  steps: z.record(z.string(), Decision).default({}),
  /** Scene decisions, keyed "<sceneId>" (all languages) or "<sceneId>@<lang>". */
  scenes: z.record(z.string(), Decision).default({}),
});
export type Approvals = z.infer<typeof Approvals>;

export const Comment = z.object({
  id: z.string(),
  at: z.string(),
  by: z.string().default('owner'),
  /** Pipeline step the comment is about (script, visuals, voice, render...). */
  step: z.string().optional(),
  scene: z.string().optional(),
  lang: z.string().optional(),
  /** Seconds into the rendered video, for comments made while watching. */
  time: z.number().min(0).optional(),
  /** File the comment is about, relative to the channel root. */
  file: z.string().optional(),
  text: z.string().min(1),
  /** open: to do. addressed: a skill or run changed something (see reply); the owner checks it. resolved: closed by the owner. */
  status: z.enum(['open', 'addressed', 'resolved']).default('open'),
  /** What the skill did, written when it marks the comment addressed. */
  reply: z.string().optional(),
  addressedAt: z.string().optional(),
  /** Studio run that addressed it. */
  run: z.string().optional(),
});
export type Comment = z.infer<typeof Comment>;

export const Comments = z.object({version: z.literal(1).default(1), comments: z.array(Comment).default([])});
export type Comments = z.infer<typeof Comments>;

const readJson = <T>(file: string, schema: z.ZodType<T>, empty: T): T => {
  if (!existsSync(file)) return empty;
  const r = schema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!r.success) throw new Error(`${file}: ${r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  return r.data;
};
/** Write via a temp file so a crash never leaves half a JSON file the skills would choke on. */
export const writeJson = (file: string, data: unknown) => {
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  renameSync(tmp, file);
};
export const readApprovals = (file: string): Approvals => readJson(file, Approvals, {version: 1, steps: {}, scenes: {}});
export const readComments = (file: string): Comments => readJson(file, Comments, {version: 1, comments: []});

/**
 * Keys that record a review decision, not content. Approving writes them (storyboard.json `approved` via vp approve,
 * claims.json `signoff` via the studio), so they must not count, or the approval would make its own step stale.
 */
const REVIEW_KEYS: Record<string, string[]> = {'storyboard.json': ['approved'], 'claims.json': ['signoff']};
/** storyboard.json also keeps only the base language in the fingerprint: see contentForPrint. */
/** claims.json also drops each claim's `scenes` (links Visuals adds) from the fingerprint: see contentForPrint. */
const contentForPrint = (f: string): Buffer | string => {
  const raw = readFileSync(f);
  const keys = REVIEW_KEYS[f.split(/[\\/]/).pop()!];
  if (!keys) return raw;
  try {
    const j = JSON.parse(raw.toString('utf8'));
    for (const k of keys) delete j[k];
    // Scene links in claims.json are written later by Visuals; they are not Research's work, so they must not make
    // an approved Research step look changed (Autopilot re-reviewed Research after every Visuals edit).
    if (Array.isArray(j.claims)) for (const c of j.claims) if (c && typeof c === 'object') delete c.scenes;
    // `exempt` (worked-example numbers) is also Visuals' addition, not a Research change: it must not rerun Script.
    delete j.exempt;
    // Other languages in storyboard.json are Localize's work (merge.py writes them in): keep only the base language,
    // or every Localize run would make Visuals look changed and loop Visuals -> Localize -> Visuals.
    if (j.meta && Array.isArray(j.scenes)) {
      const base = j.meta.base ?? 'en';
      const only = (o: any) => (o && typeof o === 'object' && !Array.isArray(o) && base in o ? {[base]: o[base]} : o);
      j.meta = {...j.meta, title: only(j.meta.title), langs: undefined};
      for (const s of j.scenes) if (s && typeof s === 'object') {
        if (s.narration) s.narration = only(s.narration);
        if (s.on_screen_text) s.on_screen_text = only(s.on_screen_text);
        if (s.text && typeof s.text === 'object') for (const k of Object.keys(s.text)) s.text[k] = only(s.text[k]);
      }
    }
    return JSON.stringify(j);
  } catch { return raw; }
};

/** Fingerprint of files (content) + extra strings. Missing files count as "missing". */
export const fingerprint = (files: string[], extra: string[] = []) => {
  const h = createHash('sha1');
  for (const f of [...files].sort()) {
    h.update(f);
    if (existsSync(f) && statSync(f).isFile()) h.update(contentForPrint(f));
    else h.update('missing');
  }
  for (const e of extra) h.update(e);
  return h.digest('hex').slice(0, 16);
};

/** Fingerprint of one scene: everything in the storyboard that changes what the viewer sees or hears. */
export const sceneFingerprint = (scene: unknown) => createHash('sha1').update(JSON.stringify(scene)).digest('hex').slice(0, 16);

export type DecisionState = 'none' | 'approved' | 'changes' | 'stale';
/** approved/changes, or stale when the thing changed after the decision. */
export const decisionState = (d: Decision | undefined, current?: string): DecisionState => {
  if (!d) return 'none';
  if (d.fingerprint && current && d.fingerprint !== current) return 'stale';
  return d.status;
};

export const newCommentId = (now = new Date()) => `c${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * Studio step approvals are the human sign-offs `vp check --stage voice|upload` asks for (claims.json `signoff`).
 * Without this bridge a video approved end to end in the app still fails its own Check step with SIGNOFF_MISSING.
 */
export const STEP_GATES: Record<string, (langs: string[], base: string) => string[]> = {
  topic: () => ['topic'], research: () => ['research'], script: () => ['script'], visuals: () => ['storyboard'],
  localize: (langs, base) => langs.filter((l) => l !== base).map((l) => `translation-${l}`),
  voice: () => ['voice'], stills: () => ['stills'], render: () => ['final'], thumbnail: () => ['thumbnail'],
};
export const STUDIO_SIGNOFF_NOTE = 'approved in vp studio';
type Signoffs = Record<string, {by: string; date: string; note?: string}>;
/**
 * New signoff map: gates of steps approved now are signed (by, date); gates the studio signed earlier whose step is
 * no longer approved are removed. Sign-offs written by hand (other note) are never touched.
 */
export function syncSignoffs(current: Signoffs | undefined, approved: {step: string; by: string; at: string}[], langs: string[], base: string): Signoffs {
  const out: Signoffs = {...(current ?? {})};
  const want = new Map<string, {by: string; date: string; note: string}>();
  for (const a of approved) for (const g of STEP_GATES[a.step]?.(langs, base) ?? []) want.set(g, {by: a.by, date: a.at.slice(0, 10), note: STUDIO_SIGNOFF_NOTE});
  for (const [g, s] of Object.entries(out)) if (s.note === STUDIO_SIGNOFF_NOTE && !want.has(g)) delete out[g];
  for (const [g, s] of want) if (!out[g] || out[g].note === STUDIO_SIGNOFF_NOTE) out[g] = s;
  return out;
}
