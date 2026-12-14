/**
 * How a video moves through its steps: which steps can run now (Run stage), and what Autopilot does next.
 * Pure: takes the video state and its runs, returns actions; the server (cli/studio-autopilot.ts) carries them out.
 * Tested in test/studio-flow.test.ts.
 *
 * Autopilot ("Auto to draft"): runs every free step from Topic to the draft render. Claude steps are checked by a
 * second, read-only Claude pass against the step's gate; vp steps by their exit code and the early gates. A failed
 * gate sends the step that owns the problem back with the failures as its instruction (at most MAX_FIXES times),
 * then stops for the owner. It never runs paid voice, a final render, uploads, or signs anything off for the owner:
 * its approvals are by "autopilot", which `vp check --stage upload` does not count as a human sign-off.
 */
import type {AutopilotDecision, AutopilotState, RunState, StepState, VideoState} from './api-types';
import {STEPS, type StageId} from './steps';
import {knownScenes, scopeFor, type Scope} from './scope';

export const AUTOPILOT = 'autopilot';
/** Steps Autopilot runs. Check (sign-offs) and Publish pack wait for the owner. */
export const AUTOPILOT_SCOPE = ['topic', 'research', 'script', 'claims', 'media', 'visuals', 'thumbnail', 'localize', 'voice', 'stills', 'watch', 'render'];
export const MAX_FIXES = 2;
export const MAX_TRIES = 3;

export type PilotDecision = AutopilotDecision;
export type PilotState = AutopilotState;

export type Action =
  /** fresh: its inputs changed, so earlier tries don't count (tries restart at 1). Lane runs count tries per language. */
  /** scope: a fix that may only edit the named scenes (src/studio/scope.ts). */
  | {kind: 'run'; step: string; langs?: string[]; instruction?: string; why?: string; fresh?: boolean | string[]; scope?: Scope;
      /** Continue this Claude session (a run a lost connection cut off) instead of starting a new one. No lead brief. */
      resume?: string}
  /** scenes: a re-check after a scoped fix judges only these scenes. */
  | {kind: 'review'; step: string; fingerprint: string; why?: string; scenes?: string[]}
  | {kind: 'approve'; step: string; reason: string}
  /** instruction: kept for the owner's next run (a fix that waits for an earlier step, e.g. Visuals waiting for Media). */
  | {kind: 'reset'; steps: string[]; budget?: string; instruction?: {step: string; text: string}}
  | {kind: 'unapprove'; step: string}
  | {kind: 'note'; decision: PilotDecision}
  | {kind: 'block'; step: string; message: string}
  | {kind: 'pause'; message: string; long?: string}
  | {kind: 'done'; message: string};

const ok = (s?: StepState) => !!s && (s.status === 'approved' || s.status === 'skip');
const live = (r: RunState) => r.status === 'queued' || r.status === 'running';

/** Steps that need `id`, directly or through others (what a redo of `id` makes out of date). */
export const dependents = (id: string): string[] => {
  const out = new Set<string>();
  // Through laneNeeds only the other languages go out of date (Localize → hi voice), and whole-video steps such as
  // Visuals read only the base language's voice (voice first): so from there only lane steps follow.
  const add = (x: string, otherLangs = false) => { for (const s of STEPS) {
    if (s.id === id || out.has(s.id)) continue;
    if (s.needs.includes(x) && (!otherLangs || s.lane)) { out.add(s.id); add(s.id, otherLangs); }
    else if (s.laneNeeds === x) { out.add(s.id); add(s.id, true); }
  } };
  add(id);
  return [...out];
};

/** Newest output time of a step, per language for lane outputs ('' = not per language). */
const newest = (s: StepState, lang?: string) => Math.max(0, ...s.outputs.filter((o) => lang === undefined || !o.lang || o.lang === lang).map((o) => o.mtime));

/** Languages a lane step still has to make: no output yet, or older than what it is made from. */
export const laneTodo = (v: VideoState, s: StepState): string[] => {
  const by = (id: string) => v.steps.find((x) => x.id === id)!;
  return v.langs.filter((lang) => {
    const mine = newest(s, lang);
    if (!s.outputs.some((o) => o.lang === lang)) return true;
    const from = Math.max(...s.needs.map((n) => newest(by(n), lang)), lang !== v.base && STEPS.find((x) => x.id === s.id)?.laneNeeds ? newest(by(STEPS.find((x) => x.id === s.id)!.laneNeeds!)) : 0);
    return from > mine + 1000;
  });
};

/** A step's outputs together with what they were made from: p.kept holds this, so any later edit of either ends it. */
export const keptKey = (v: VideoState, s: StepState) => [s.fingerprint, ...s.needs.map((n) => v.steps.find((x) => x.id === n)?.fingerprint ?? '')].join('|');

/** Seconds an upstream change must be quiet before dependent steps rerun (the owner may still be editing). */
export const SETTLE_S = 60;

/** The step whose newer output makes this one out of date (e.g. the script changed after the storyboard was made), or null. */
export const outdatedBy = (v: VideoState, s: StepState): StepState | null => {
  if (!s.outputs.length || s.status === 'skip') return null;
  const by = (id: string) => v.steps.find((x) => x.id === id);
  if (s.lane) {
    const def = STEPS.find((x) => x.id === s.id)!;
    for (const lang of v.langs) {
      if (!s.outputs.some((o) => o.lang === lang)) continue;
      const mine = newest(s, lang);
      const src = [...s.needs, ...(lang !== v.base && def.laneNeeds ? [def.laneNeeds] : [])].map(by).find((n) => n && n.status !== 'skip' && newest(n, n.lane ? lang : undefined) > mine + 1000);
      if (src) return src;
    }
    return null;
  }
  return s.needs.map(by).find((n) => n && n.status !== 'skip' && (n.lane ? newest(n, v.base) : (n.updated ?? 0)) > (s.updated ?? 0) + 1000) ?? null;
};

/**
 * The draft render per language is stale when anything it is made from, however far upstream
 * (Visuals, Localize, Voice...), changed after it was rendered: lang -> that step's id.
 * Unlike outdatedBy this follows the whole chain, so a Visuals edit before Voice reruns still counts.
 */
export const staleDrafts = (v: VideoState): Record<string, string> => {
  const render = v.steps.find((x) => x.id === 'render');
  if (!render) return {};
  const ups = new Set<string>();
  const add = (id: string) => { const d = STEPS.find((x) => x.id === id); for (const n of [...(d?.needs ?? []), ...(d?.laneNeeds ? [d.laneNeeds] : [])]) if (!ups.has(n)) { ups.add(n); add(n); } };
  add('render');
  const out: Record<string, string> = {};
  for (const lang of v.langs) {
    if (!render.outputs.some((o) => o.lang === lang && o.kind === 'video')) continue;
    const mine = newest(render, lang);
    const src = v.steps.find((n) => ups.has(n.id) && n.status !== 'skip' && (n.lane ? newest(n, lang) : (n.updated ?? 0)) > mine + 1000);
    if (src) out[lang] = src.id;
  }
  return out;
};

/** Can this step start now: what it needs is approved (a lane language also needs its translation), and it isn't running. */
export const readiness = (v: VideoState, s: StepState, runs: RunState[]): {ready: boolean; langs?: string[]; why?: string} => {
  if (s.status === 'skip') return {ready: false, why: 'not needed'};
  const by = (id: string) => v.steps.find((x) => x.id === id);
  // A per-language step (Voice) is enough for a whole-video step once its base language is made: Visuals plans on the
  // base voice while other languages wait for Localize, which waits for Visuals (voice first).
  const baseMade = (n?: StepState) => !!n?.lane && !s.lane && n.status !== 'changes' && n.outputs.some((o) => o.lang === v.base) && !laneTodo(v, n).includes(v.base);
  const missing = s.needs.filter((n) => !ok(by(n)) && !baseMade(by(n)));
  if (missing.length) return {ready: false, why: `waits for ${missing.map((n) => by(n)?.name ?? n).join(', ')}`};
  if (runs.some((r) => live(r) && (r.step === s.id || r.step === `review:${s.id}`))) return {ready: false, why: 'running'};
  if (!s.lane) return {ready: true};
  const def = STEPS.find((x) => x.id === s.id)!;
  const translated = !def.laneNeeds || ok(by(def.laneNeeds));
  const langs = laneTodo(v, s).filter((l) => l === v.base || translated);
  // Nothing left to make: ready to be checked (Autopilot) or approved; Run stage has nothing to start.
  return {ready: true, langs, ...(langs.length ? {} : {why: translated ? 'all languages made' : `other languages wait for ${by(def.laneNeeds!)?.name}`})};
};

/** Run stage: every step of the stage that can start now and has nothing to review yet (or is out of date). */
export const stageRuns = (v: VideoState, runs: RunState[], stage: StageId): Action[] => {
  const out: Action[] = [];
  for (const s of v.steps.filter((x) => x.stage === stage)) {
    if (s.status === 'approved') continue;
    const r = readiness(v, s, runs);
    if (!r.ready) continue;
    if (s.lane) { if (r.langs?.length) out.push({kind: 'run', step: s.id, langs: r.langs}); }
    else if (!s.outputs.length || s.status === 'todo' || s.status === 'changes' || s.outdatedBy) out.push({kind: 'run', step: s.id});
  }
  return out;
};

/** The JSON verdict a review run ends with: {"approve": bool, "reason": "...", "fix": "..."}. */
export const parseReview = (text?: string): {approve: boolean; reason: string; fix?: string; scenes?: string[]} | null => {
  if (!text) return null;
  // Scan back for the last balanced JSON object with "approve". Braces inside strings (script markers like {#ibm3})
  // are fine: JSON.parse decides, not a brace-free pattern.
  for (let end = text.lastIndexOf('}'); end >= 0; end = text.lastIndexOf('}', end - 1)) {
    for (let start = text.lastIndexOf('{', end); start >= 0; start = text.lastIndexOf('{', start - 1)) {
      const chunk = text.slice(start, end + 1);
      if (!chunk.includes('"approve"')) continue;
      try {
        const j = JSON.parse(chunk);
        if (j && typeof j.approve === 'boolean') return {approve: j.approve, reason: String(j.reason ?? '').slice(0, 300), fix: j.fix ? String(j.fix).slice(0, 2000) : undefined, ...(Array.isArray(j.scenes) && j.scenes.length ? {scenes: j.scenes.map(String).slice(0, 60)} : {})};
      } catch { /* not this span: widen */ }
    }
  }
  return null;
};

/** The end of a failed run's log, for the next try and the owner. */
const failureText = (r: RunState) => r.log.filter((l) => !/^[✓✗■]/.test(l)).slice(-8).join('\n').slice(-1500);
const lastLine = (r: RunState) => r.log.filter((l) => !/^[✓✗■]/.test(l)).at(-1)?.slice(0, 200) ?? `exit ${r.code ?? '?'}`;

/**
 * The computer could not reach Claude's API (no internet, DNS). Nothing in the video is wrong and a retry fails the
 * same way until the connection is back: Autopilot stops at once, spends no try, and says so. Wording from Claude
 * Code's own error ("Can't reach the API server — check your internet or DNS (ENOTFOUND)") plus Node's network codes.
 */
export const NETWORK_DOWN = /can't reach the api server|check your internet|\b(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH)\b/i;
export const NETWORK_MESSAGE = "No connection to Claude's API from this computer (internet or DNS). Check the connection, then press Try again.";
export const CUT_NOTE = 'Your previous run of this step was cut off by a lost connection, not by anything in the work. Check what is already on disk, continue from where you stopped and finish the step.';
const logTail = (r: RunState) => r.log.slice(-12).join('\n');

/** Start over: told to a Claude step whose files from an earlier round are still there. */
export const REDO_NOTE = 'The owner asked to start this video over. Make this step again from the beginning: read its inputs afresh and replace this step\'s existing files instead of keeping or lightly editing them.';

/**
 * Free code checks that must pass on a step's outputs BEFORE Claude reviews them: step -> the vp step that checks it.
 * Script: the script fact check (`vp check --script`, no Claude) runs first, so a script with an unsourced number
 * goes back without a review being spent on it, and is reviewed once instead of twice.
 */
export const PRE_REVIEW: Record<string, string> = {script: 'claims'};

/**
 * Autopilot's next actions. Called every few seconds while it runs; returns nothing while runs are going and nothing
 * is ready. Steps run side by side when their needs allow (Visuals with Thumbnail, a language's voice with another's
 * translation).
 */
export type PilotConfig = {pauseAfter: string[]; maxFixes: number; maxRunMinutes?: number};
export const autopilotTick = (v: VideoState, runs: RunState[], p: PilotState, cfg: PilotConfig = {pauseAfter: [], maxFixes: MAX_FIXES}, now = new Date().toISOString()): Action[] => {
  const acts: Action[] = [];
  const MAX = cfg.maxFixes;
  const approve = (id: string, reason: string) => {
    acts.push({kind: 'approve', step: id, reason});
    if (cfg.pauseAfter.includes(id)) acts.push({kind: 'pause', message: `Paused after ${by(id)?.name ?? id}, as this channel asks: check it, then Continue`});
  };
  const by = (id: string) => v.steps.find((x) => x.id === id);
  const sendBack = (owner: string, instruction: string, reason: string, from: string, budget = owner, scenes?: string[], byReview = false): boolean => {
    // Failures that name scenes: the rerun edits those scenes only (fewer tokens, nothing else to re-check).
    const sc = scopeFor(owner, scenes, v.scenes?.length ?? 0);
    const scope: Scope | undefined = sc ? {...sc, by: byReview ? 'review' : 'gate'} : undefined;
    // Already on its way (the lead is writing its brief, or it is queued/running): don't count another fix every tick.
    if (p.briefing?.[owner] || runs.some((r) => live(r) && (r.step === owner || r.step === `lead:${owner}`))) return true;
    if ((p.fixes[budget] ?? 0) >= MAX) return false;
    // Two gates can send the same step back in one tick (Stills framing + render standard): one rerun carries both notes.
    const queued = acts.find((a): a is Extract<Action, {kind: 'run'}> => a.kind === 'run' && a.step === owner);
    if (queued) {
      acts.push({kind: 'reset', steps: [], budget});
      acts.push({kind: 'note', decision: {step: from, at: now, verdict: 'sent back', reason: `${reason} → added to ${by(owner)?.name ?? owner}'s rerun`}});
      queued.instruction = `${queued.instruction ?? ''}\n\nAlso: ${instruction}`.trim();
      // Both scoped: the union of their scenes (if still a minority of the video). One is not: the whole step runs.
      const both = queued.scope && scope ? scopeFor(owner, [...queued.scope.scenes, ...scope.scenes], v.scenes?.length ?? 0) : undefined;
      queued.scope = both ? {...both, by: queued.scope!.by === 'review' || byReview ? 'review' : 'gate'} : undefined;
      if (!queued.scope) delete queued.scope;
      return true;
    }
    // The owner reads a step that is not approved yet (Media added before Visuals, or sent back itself): the fix waits
    // and rides on the owner's next run, once its inputs are ready. Running it now would plan without them.
    const waiting = (by(owner)?.needs ?? []).filter((n) => AUTOPILOT_SCOPE.includes(n) && by(n) && !['approved', 'skip'].includes(by(n)!.status));
    if (waiting.length) {
      acts.push({kind: 'reset', steps: [owner, ...dependents(owner)].filter((x) => AUTOPILOT_SCOPE.includes(x)), budget, instruction: {step: owner, text: instruction}});
      acts.push({kind: 'note', decision: {step: from, at: now, verdict: 'sent back', reason: `${reason} → ${by(owner)?.name ?? owner} again after ${waiting.map((n) => by(n)?.name ?? n).join(', ')}`}});
      return true;
    }
    acts.push({kind: 'reset', steps: [owner, ...dependents(owner)].filter((x) => AUTOPILOT_SCOPE.includes(x)), budget});
    acts.push({kind: 'note', decision: {step: from, at: now, verdict: 'sent back', reason: owner === from ? reason : `${reason} → ${by(owner)?.name ?? owner} again`}});
    acts.push({kind: 'run', step: owner, instruction, why: scope ? `Fixing ${scope.scenes.length} scene${scope.scenes.length > 1 ? 's' : ''} only (${scope.scenes.slice(0, 6).join(', ')}${scope.scenes.length > 6 ? ', …' : ''})` : `With the fix: ${instruction.slice(0, 200)}`, ...(scope ? {scope} : {})});
    return true;
  };
  const nowMs = Date.parse(now);
  // A Claude step running far longer than a step should (a worker that wandered into another step's job): pause and
  // ask, once per run. The run itself is left alone: stopping it would throw its work away.
  const cap = cfg.maxRunMinutes ?? 0;
  const slow = cap > 0 ? runs.find((r) => r.status === 'running' && r.runner === 'claude' && r.startedAt && AUTOPILOT_SCOPE.includes(r.step)
    && nowMs - Date.parse(r.startedAt) > cap * 60_000 && !p.long?.includes(r.id)) : undefined;
  if (slow) {
    const mins = Math.round((nowMs - Date.parse(slow.startedAt!)) / 60_000);
    const name = by(slow.step)?.name ?? slow.step;
    acts.push({kind: 'note', decision: {step: slow.step, at: now, verdict: 'warning', reason: `${name} has been running ${mins} min (limit ${cap})`}});
    acts.push({kind: 'pause', long: slow.id, message: `${name} has been running ${mins} min, longer than the ${cap} min this channel allows. It is still working and nothing is lost. Continue lets it finish and carries on; Stop ends it.`});
    return acts;
  }
  const settled = (src: StepState) => nowMs - (src.updated ?? 0) > SETTLE_S * 1000;
  for (const id of AUTOPILOT_SCOPE) {
    const s = by(id);
    if (!s || s.status === 'skip') continue;
    // A run that finished after the source changed counts even when it left the files as they were (a Thumbnail
    // rerun after a Script tweak can rightly keep the same images): otherwise it looks like "no output" forever.
    const src0 = outdatedBy(v, s);
    const src = src0 && runs.some((x) => x.step === id && x.status === 'done' && Date.parse(x.endedAt ?? x.queuedAt) > (src0.updated ?? 0)) ? null : src0;
    if (s.status === 'approved') {
      // Approved, but the Localize gate finds a language missing from storyboard.json (Voice would read English): redo it.
      const lost = (s.checks ?? []).find((c) => c.at === 'localize' && !c.ok);
      if (lost) {
        acts.push({kind: 'unapprove', step: id});
        acts.push({kind: 'note', decision: {step: id, at: now, verdict: 'warning', reason: `${lost.fails.slice(0, 2).join('; ')}: running ${s.name} again`}});
        continue;
      }
      // Something it was made from changed (e.g. the script was edited): take the approval back so it runs again.
      // (Not after a scoped fix upstream that code verified changed no words: p.kept.)
      if (src && settled(src) && p.kept?.[id] !== keptKey(v, s) && !runs.some((r) => live(r) && r.step === src.id)) {
        acts.push({kind: 'unapprove', step: id});
        acts.push({kind: 'note', decision: {step: id, at: now, verdict: 'warning', reason: `${src.name} changed after ${s.name} was made: running it again`}});
      }
      continue;
    }
    // Changed after approval while a later step is running: that later step is editing a shared file (Visuals adds
    // scene links to claims.json). Wait until it finishes instead of re-reviewing on every write.
    if (s.status === 'stale' && runs.some((x) => live(x) && dependents(id).includes(x.step))) continue;
    const r = readiness(v, s, runs);
    if (!r.ready) continue;
    // Sent back only because a step it is made from had a scoped fix, and that fix changed no narration or on-screen
    // text: these outputs are still right. Approve them as they are instead of making and reviewing them again.
    if (p.kept?.[id] && p.kept[id] === keptKey(v, s) && s.outputs.length && !(s.checks ?? []).some((c) => !c.ok)) {
      approve(id, 'The scoped fix before it changed no narration or on-screen text: nothing to redo.');
      if (acts.at(-1)?.kind === 'pause') return acts;
      continue;
    }
    const mine = runs.filter((x) => x.step === id);
    const last = mine[0];
    const tries = p.tries[id] ?? 0;
    // A run that failed after the outputs were made: try again, then stop.
    if (last && last.status === 'failed' && Date.parse(last.endedAt ?? last.queuedAt) > (s.updated ?? 0) && !(p.resumedAt && last.queuedAt < p.resumedAt)) {
      // Retrying blind wastes a run: stop at once when nothing would change (sign-in, a vp command that fails the same
      // way every time); a Claude step tries again with what went wrong as its instruction.
      const why = failureText(last);
      const tail = last.log.slice(-12).join('\n');
      // Claude's plan limit: nothing to fix and every retry fails the same way. Stop at once (no tries spent) with the reset time.
      if (/(?:hit|reached) your [^\n]*limit|usage limit|rate limit/i.test(tail)) {
        const reset = tail.match(/resets?\s+([^\n·]+)/i)?.[1]?.trim();
        acts.push({kind: 'block', step: id, message: `Claude's usage limit is reached${reset ? ` (resets ${reset})` : ''}. Press Try again after the reset.`});
        return acts;
      }
      if (NETWORK_DOWN.test(tail)) { acts.push({kind: 'block', step: id, message: `${s.name} was cut off: ${NETWORK_MESSAGE}${last.session ? ' It continues where it stopped.' : ''}`}); return acts; }
      if (/not signed in|authentication|log ?in|\/login|credit balance/i.test(tail)) { acts.push({kind: 'block', step: id, message: `${s.name} could not run: ${lastLine(last)}. Sign Claude in (Setup), then Try again.`}); return acts; }
      if (s.runner === 'vp' || tries >= MAX_TRIES) { acts.push({kind: 'block', step: id, message: `${s.name} failed${tries > 1 ? ` ${tries} times` : ''}: ${lastLine(last)}`}); return acts; }
      acts.push({kind: 'run', step: id, instruction: `The previous run of this step failed. What it printed last:\n${why}\nFix the cause and finish the step.${p.instruction[id] ? `\n\n${p.instruction[id]}` : ''}`, why: `Last run failed: ${lastLine(last)}`});
      continue;
    }
    // Try again after a lost connection: the cut-off Claude session picks up where it stopped (its context is intact),
    // instead of a new worker redoing the whole step.
    if (last && last.status === 'failed' && last.runner === 'claude' && last.session && !s.lane && NETWORK_DOWN.test(logTail(last)) && Date.parse(last.endedAt ?? last.queuedAt) > (s.updated ?? 0)) {
      acts.push({kind: 'run', step: id, instruction: CUT_NOTE, resume: last.session, why: 'Continuing the run the lost connection cut off'});
      continue;
    }
    if (s.lane && r.langs?.length) {
      // Per language: English re-voiced three times after Visuals changed must not use up Hindi's tries.
      // A language that already has output is being redone because its inputs changed: a fresh start.
      const redo = r.langs.filter((l) => s.outputs.some((o) => o.lang === l));
      const langTries = Math.max(...r.langs.filter((l) => !redo.includes(l)).map((l) => p.tries[`${id}:${l}`] ?? 0), 0);
      if (langTries >= MAX_TRIES + (p.fixes[id] ?? 0)) { acts.push({kind: 'block', step: id, message: `${s.name} keeps coming out incomplete (${r.langs.join(', ')})`}); return acts; }
      acts.push({kind: 'run', step: id, langs: r.langs, why: `For ${r.langs.join(', ')}${redo.length ? ` (${redo.join(', ')}: made from something that changed)` : ''}`, ...(redo.length ? {fresh: redo} : {})});
      continue;
    }
    // A lane step is checked and approved once every language is made (others may still wait for their translation).
    if (s.lane && laneTodo(v, s).length) continue;
    const outdated = !s.lane && !!src && settled(src);
    // A vp step (claims check, voice, stills) counts only after a run of it that is newer than what it reads.
    const lastDone = mine.find((x) => x.status === 'done');
    const needsAt = Math.max(0, ...s.needs.map((n) => by(n)?.updated ?? 0));
    const unrun = s.runner === 'vp' && !s.lane && (!lastDone || Date.parse(lastDone.endedAt ?? lastDone.queuedAt) < needsAt);
    // Start over (the owner asked to make everything again from Topic): existing outputs do not count until the step ran once more.
    const redo = !s.lane && !!p.redo?.[id];
    // Changes asked on a measuring step (Stills, Render): rerunning the measure changes nothing, so the person's note
    // goes to the step that owns the failing checks (Visuals), with their fixes, and the measure runs again after it.
    if (s.status === 'changes' && s.runner === 'vp' && s.outputs.length && !outdated && !unrun && !redo) {
      const owners = [...new Set((s.checks ?? []).filter((c) => !c.ok && c.fix && c.fix.step !== id).map((c) => c.fix!.step))];
      const owner = owners[0] ?? s.needs.find((n) => by(n)?.runner === 'claude' && AUTOPILOT_SCOPE.includes(n));
      if (owner) {
        const fixes = (s.checks ?? []).filter((c) => !c.ok && c.fix?.step === owner).map((c) => c.fix!.instruction);
        const instruction = [s.decision?.note ? `The person asked at ${s.name}: ${s.decision.note}` : '', ...fixes].filter(Boolean).join('\n\nAlso: ');
        acts.push({kind: 'reset', steps: [owner, ...dependents(owner)].filter((x) => AUTOPILOT_SCOPE.includes(x)), budget: `${owner}:asked`});
        acts.push({kind: 'note', decision: {step: id, at: now, verdict: 'sent back', reason: `Changes asked → ${by(owner)?.name ?? owner} again`}});
        acts.push({kind: 'run', step: owner, instruction, why: `Changes asked at ${s.name}`});
        continue;
      }
    }
    if (!s.outputs.length || s.status === 'todo' || s.status === 'changes' || outdated || unrun || redo) {
      // A fresh run (its inputs changed, or start over) starts its tries again at 1: earlier tries were on other inputs.
      const fresh = outdated || unrun || redo;
      if (!fresh && tries >= MAX_TRIES + (p.fixes[id] ?? 0)) { acts.push({kind: 'block', step: id, message: `${s.name} made no output after ${tries} runs`}); return acts; }
      acts.push({kind: 'run', step: id, instruction: redo && s.runner === 'claude' ? [REDO_NOTE, p.instruction[id]].filter(Boolean).join('\n\n') : p.instruction[id], ...(fresh ? {fresh: true} : {}), why: redo ? 'Starting over from Topic' : outdated ? `${src!.name} changed after it was made` : unrun ? 'What it reads changed' : s.status === 'changes' ? 'Changes were asked for' : tries ? `Try ${tries + 1}: the last run left no output` : 'Its inputs are ready'});
      continue;
    }
    // Outputs are here: gates first (cheap, measured), then Claude's review.
    const failing = (s.checks ?? []).filter((c) => !c.ok);
    const hard = failing.filter((c) => !c.estimated);
    const std = s.standard && !s.standard.ok ? s.standard : undefined;
    if (std) {
      const fails = std.results.filter((x) => !x.ok).map((x) => `${x.lang}: ${x.fails.join('; ')}`).join(' · ');
      // The render standard has its own fix budget: Visuals may already have spent its tries on the early estimates.
      if (!sendBack('visuals', `The draft render missed the visual standard (${fails}). Fix the storyboard so the next render passes: the scenes named hold still too long (give them more visual beats tied to narration markers, or split them); "solid" is how much of the frame has content (bigger subjects, fuller layouts when it is low). Do not change the narration.`, `Below the standard: ${fails}`, id, 'visuals:render')) {
        acts.push({kind: 'block', step: id, message: `The draft still misses the standard after ${MAX} fixes: ${fails}`});
        return acts;
      }
      continue;
    }
    // Estimates share the owner's budget; a measured gate (stills, voice) gets its own, so early estimate fixes don't use it up.
    const fixable = failing.find((c) => c.fix && (p.fixes[c.estimated ? c.fix.step : `${c.fix.step}:${c.at}`] ?? 0) < MAX);
    if (fixable) {
      const budget = fixable.estimated ? fixable.fix!.step : `${fixable.fix!.step}:${fixable.at}`;
      sendBack(fixable.fix!.step, fixable.fix!.instruction, `${fixable.estimated ? 'Likely below' : 'Below'} the standard${fixable.lang ? ` (${fixable.lang})` : ''}: ${fixable.fails.slice(0, 3).join('; ')}`, id, budget, fixable.scenes);
      continue;
    }
    // A fix for this failure is already on its way (its owner's brief is being written, or it is queued or running):
    // wait for it. Its budget may be spent by the send-back that started it; blocking now would stop a fix mid-flight.
    if (failing.some((c) => c.fix && (p.briefing?.[c.fix.step] || runs.some((r) => live(r) && (r.step === c.fix!.step || r.step === `lead:${c.fix!.step}`))))) continue;
    if (hard.length) {
      acts.push({kind: 'block', step: id, message: `${s.name}: ${hard.map((c) => `${c.lang ? `${c.lang}: ` : ''}${c.fails.join('; ')}`).join(' · ')}${hard.find((c) => c.advice)?.advice ? `. ${hard.find((c) => c.advice)!.advice}` : ''}`});
      return acts;
    }
    if (id === 'render') {
      // Done only when this tick changed nothing upstream (a send-back, rerun or Localize redo) and nothing is running:
      // otherwise an old passing draft would end Autopilot before the redo it just asked for starts.
      const moving = acts.some((a) => a.kind !== 'note') || runs.some(live);
      if (!moving) acts.push({kind: 'done', message: 'Your turn: watch the draft'});
      return acts;
    }
    const warn = failing.length ? ` Warning: ${failing.flatMap((c) => c.fails).slice(0, 2).join('; ')}.` : '';
    if (s.runner === 'vp') { approve(id, `${last ? `${last.command} finished` : 'Output present'}; checks pass.${warn}`); if (acts.at(-1)?.kind === 'pause') return acts; continue; }
    // Free checks before Claude's: the code check of this step's outputs must have run on this version and pass.
    const pre = PRE_REVIEW[id] ? by(PRE_REVIEW[id]) : undefined;
    if (pre && pre.status !== 'skip') {
      const preRuns = runs.filter((x) => x.step === pre.id);
      if (preRuns.some(live)) continue;
      const newer = (x: RunState) => Date.parse(x.endedAt ?? x.queuedAt) >= (s.updated ?? 0);
      const ran = preRuns.find((x) => x.status === 'done' && newer(x));
      if (!ran) {
        if (preRuns[0]?.status === 'failed' && newer(preRuns[0])) { acts.push({kind: 'block', step: id, message: `${pre.name} could not run on the ${s.name.toLowerCase()}: ${lastLine(preRuns[0])}`}); return acts; }
        acts.push({kind: 'run', step: pre.id, fresh: true, why: `Free check before Claude reviews ${s.name}`});
        continue;
      }
      const bad = (pre.checks ?? []).filter((c) => !c.ok);
      if (bad.length) {
        const c = bad.find((x) => x.fix);
        const what = bad.flatMap((x) => x.fails).slice(0, 3).join('; ');
        if (c && sendBack(c.fix!.step, c.fix!.instruction, `${pre.name} failed before review: ${what}`, id, `${c.fix!.step}:${c.at}`)) continue;
        acts.push({kind: 'block', step: id, message: `${s.name}: ${pre.name} still fails${c ? ` after ${MAX} fixes` : ''}: ${what}`});
        return acts;
      }
    }
    // A scoped gate fix of outputs Claude already passed, verified in code (other scenes and all narration unchanged,
    // gates above pass): no second review.
    if (p.scopedOk?.[id] === s.fingerprint) { approve(id, `Scoped fix verified in code: only the named scenes changed, narration untouched, gates pass.${warn}`); if (acts.at(-1)?.kind === 'pause') return acts; continue; }
    // Claude step: a read-only review against the gate, once per version of the outputs.
    const review = runs.find((x) => x.step === `review:${id}`);
    // After a scoped fix that kept to its scenes, the check reads those scenes only: the rest passed before (or, for a
    // review's own send-back, the reviewer read it all and named every scene with a problem).
    const sc = p.scoped?.[id];
    const fixed = sc?.verified?.kept && (p.passed?.[id] || sc.by === 'review') ? sc.scenes : undefined;
    if (p.reviewing[id] !== s.fingerprint) { acts.push({kind: 'review', step: id, fingerprint: s.fingerprint, why: fixed ? `Checking the ${fixed.length} fixed scene${fixed.length > 1 ? 's' : ''} only` : p.reviewing[id] ? 'Its files changed since the last check' : `Checking against: ${s.gate}`, ...(fixed ? {scenes: fixed} : {})}); continue; }
    if (!review || live(review)) continue;
    const verdict = review.status === 'done' ? parseReview(review.result) : null;
    if (!verdict) {
      if ((p.tries[`review:${id}`] ?? 0) >= 2) { acts.push({kind: 'block', step: id, message: `Could not get a review of ${s.name}: ${lastLine(review)}`}); return acts; }
      acts.push({kind: 'review', step: id, fingerprint: s.fingerprint, why: `The last check gave no verdict: ${lastLine(review)}`, ...(fixed ? {scenes: fixed} : {})});
      continue;
    }
    if (verdict.approve) { approve(id, verdict.reason + warn); if (acts.at(-1)?.kind === 'pause') return acts; continue; }
    if (!sendBack(id, verdict.fix ?? verdict.reason, verdict.reason, id, id, knownScenes(verdict.scenes, (v.scenes ?? []).map((x) => x.id)), true)) {
      acts.push({kind: 'block', step: id, message: `${s.name} still doesn't pass review after ${MAX} fixes: ${verdict.reason}`});
      return acts;
    }
  }
  if (!acts.length && !runs.some(live) && AUTOPILOT_SCOPE.every((id) => ok(by(id)) || id === 'render')) acts.push({kind: 'done', message: 'Your turn: watch the draft'});
  return acts;
};

export const newPilot = (channel: string, slug: string, now = new Date().toISOString()): PilotState => ({
  version: 1, channel, slug, mode: 'draft', status: 'running', startedAt: now, updatedAt: now, message: 'Starting',
  tries: {}, fixes: {}, instruction: {}, reviewing: {}, decisions: [], runs: [],
});
