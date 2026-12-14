/**
 * What the studio app shows for a channel and its videos, read from the channel repo. Node only.
 * Everything is derived from files on disk, so a skill, a vp command or a hand edit all show up the same way.
 */
import {existsSync, mkdirSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {basename, dirname, join, relative, resolve} from 'node:path';
import {parse} from 'yaml';
import {Channel} from '../schema/channel';
import {STEPS, StepDef, fillPath, OutputKind} from './steps';
import {Approvals, Comment, decisionState, DecisionState, fingerprint, readApprovals, readComments, sceneFingerprint, writeJson} from './review';
import {paidGate, narrationHash} from '../engine/gates';
import {configureQuantities, expandNarration, expandText} from '../engine/quantities';
import {stripMarkers, Storyboard} from '../schema/storyboard';
import {buildPlan} from '../engine/plan';
import {FREE_PROVIDERS} from '../engine/gates';
import {paceGate, varietyGate, mediaGate, shotsGate, fitGate, actsGate, watchGate, storyGate, type GateCheck} from '../standard/early';
import {parseBeats} from '../engine/seed';
import {checkActs} from '../engine/stage';
import {checkShots, checkFit, ShotList} from '../media/shots';
import {classify} from '../media/licence';
import {checkVariety} from '../standard/variety';
import {checkMedia, mediaRefs, MediaRecord} from '../media/record';
import {describeUsage, libraryCatalogue, libraryUsage} from '../standard/library';
import {standardFor} from '../standard';
import {check as factCheck} from '../factcheck/check';
import {ClaimsSheet} from '../factcheck/claims';
import {outdatedBy, staleDrafts} from './flow';
import {listDrafts} from '../engine/drafts';
import type * as Api from './api-types';
import {readVideoConf, videoLanguages} from './video-langs';

export const loadChannelAt = (dir: string): Channel => {
  const file = ['channel.yaml', 'channel.yml'].map((f) => join(dir, f)).find(existsSync);
  if (!file) throw new Error(`no channel.yaml in ${dir}`);
  const r = Channel.safeParse(parse(readFileSync(file, 'utf8')));
  if (!r.success) throw new Error(`${file} is invalid: ${r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  return r.data;
};

export const listVideos = (root: string, ch: Channel) => {
  const dir = join(root, ch.paths.videos);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, {withFileTypes: true}).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name).sort();
};

const readJsonSafe = (f: string): any => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };

/** Expand one path (with an optional "*" in the last segment) to the files that exist, relative to root. */
export const expand = (root: string, rel: string): string[] => {
  const name = basename(rel);
  if (!name.includes('*')) return existsSync(join(root, rel)) && statSync(join(root, rel)).isFile() ? [rel] : [];
  const dir = dirname(rel);
  if (!existsSync(join(root, dir))) return [];
  const [pre, post] = name.split('*');
  // Forward slashes on every computer: these paths go to the UI, URLs and prompts (join gave backslashes on Windows).
  return readdirSync(join(root, dir)).filter((f) => f.startsWith(pre) && f.endsWith(post)).sort().map((f) => (dir === '.' ? f : `${dir.split('\\').join('/')}/${f}`));
};

export type OutputFile = {label: string; kind: OutputKind; path: string; lang?: string; mtime: number; size: number};
export type StepStatus = 'skip' | 'todo' | 'review' | 'approved' | 'changes' | 'stale';
export type StepState = {
  id: string; name: string; runner: StepDef['runner']; skill?: string; vp?: string[]; gate: string;
  status: StepStatus; decision?: Approvals['steps'][string]; fingerprint: string;
  outputs: OutputFile[]; missing: string[]; openComments: number; updated?: number;
  standard?: Api.StepStandard;
  /** Early gates on this step (Visuals, Voice, Stills): the visual standard checked where the problem is made. */
  checks?: GateCheck[];
  stage: StepDef['stage']; needs: string[]; lane?: boolean;
  /** Set when a step it is made from changed after it: that step's id. */
  outdatedBy?: string;
};

/** Marks the placeholder brief.md the studio writes for a new video. */
export const STARTER_MARK = '_Starter brief written by vp studio.';

/** Steps whose approval needs the render to pass the visual standard. */
export const STANDARD_STEPS = ['render', 'check'];

/** The latest render's standard result per language: the newer of render.json (final) and render-draft.json. */
export const standardResult = (root: string, ch: Channel, slug: string, langs: string[]): Api.StepStandard | undefined => {
  const results: Api.StandardResult[] = [];
  for (const lang of langs) {
    const files = ['render.json', 'render-draft.json'].map((f) => join(ch.paths.out, slug, lang, f)).filter((f) => existsSync(join(root, f)));
    const f = files.sort((a, b) => statSync(join(root, b)).mtimeMs - statSync(join(root, a)).mtimeMs)[0];
    const j = f && readJsonSafe(join(root, f));
    if (!j || typeof j.ok !== 'boolean') continue;
    let fails: string[] = Array.isArray(j.fails) ? j.fails.map(String) : [];
    // A draft speaks with the free draft voice: its speed is the tool's, not the script's (the paid voice is judged at final).
    const voice = readJsonSafe(join(root, ch.remotion.publicDir, 'voice', slug, lang, 'manifest.json'));
    if (j.mode === 'draft' && FREE_PROVIDERS.has(String(voice?.provider))) fails = fails.filter((x) => !/^narration .* wpm/.test(x));
    results.push({lang, ok: fails.length === 0, fails, version: String(j.standard ?? ''), mode: String(j.mode ?? ''), path: f});
  }
  return results.length ? {ok: results.every((r) => r.ok), results} : undefined;
};

/** Why a step cannot be approved yet, or null. Measured early-gate failures block; estimates only warn. */
export const approvalBlock = (s: {id: string; standard?: Api.StepStandard; checks?: GateCheck[]}) => {
  if (s.standard && !s.standard.ok) return `below the visual standard: ${s.standard.results.filter((r) => !r.ok).map((r) => `${r.lang}: ${r.fails.join('; ')}`).join(' · ')}. Fix the video and render again.`;
  const hard = (s.checks ?? []).filter((c) => !c.ok && !c.estimated);
  return hard.length ? `below the visual standard: ${hard.map((c) => `${c.lang ? `${c.lang}: ` : ''}${c.fails.join('; ')}`).join(' · ')}.` : null;
};

/**
 * Early gates per step, from what exists now: Visuals = pace estimated from the storyboard, Voice = wpm and pace with
 * the real voice timing per language, Stills = framing from stills-standard.json (written by vp stills).
 */
/** Languages written in a non-Latin script: their voice must not speak mostly Latin words. */
const NON_LATIN = new Set(['hi', 'te', 'ta', 'kn', 'ml', 'bn', 'mr', 'gu', 'pa', 'or', 'ur', 'ar', 'fa', 'he', 'ru', 'uk', 'el', 'th', 'ja', 'zh', 'ko']);
const readTextSafe = (p: string) => { try { return readFileSync(p, 'utf8'); } catch { return undefined; } };
export const earlyChecks = (root: string, ch: Channel, slug: string, langs: string[], rawSb: any): Record<string, GateCheck[]> => {
  const out: Record<string, GateCheck[]> = {};
  // Write stage: `vp check --script --report` (the Fact check step) leaves its result for the studio.
  const fs = readJsonSafe(join(root, ch.paths.out, slug, 'facts-script.json'));
  if (fs && typeof fs.ok === 'boolean' && Array.isArray(fs.fails)) out.claims = [{at: 'script', ok: fs.ok, fails: fs.fails.map(String), estimated: false, fix: fs.fix ?? null}];
  // Script step: the Story block (one question, running example, payoff, few numbers).
  const scriptMd = readTextSafe(join(root, ch.paths.videos, slug, 'script.md'));
  if (scriptMd != null) out.script = [storyGate(scriptMd, parseBeats(readTextSafe(join(root, ch.paths.videos, slug, 'beats.md')) ?? ''))];
  // Media step: the shot list covers the video and every pick is present and cleared (vp media shots, same rules).
  const shotsFile = join(root, ch.paths.videos, slug, 'media', 'shots.json');
  if (existsSync(shotsFile)) {
    const list = ShotList.safeParse(readJsonSafe(shotsFile));
    const pub = join(root, ch.remotion.publicDir);
    const ids = ((rawSb?.scenes ?? []) as {id: string}[]).map((x) => x.id);
    const scenes = ids.length ? ids : [...new Set([...(readTextSafe(join(root, ch.paths.videos, slug, 'beats.md')) ?? '').matchAll(/\b([a-z]+-\d{2})\b/g)].map((m) => m[1]))];
    out.media = [shotsGate(list.success ? checkShots(list.data, scenes, (f) => {
      if (!existsSync(join(pub, f))) return {exists: false, status: 'missing'};
      const rec = MediaRecord.safeParse(readJsonSafe(join(pub, dirname(f), basename(f).replace(/\.[^.]+$/, '') + '.json')));
      return {exists: true, status: rec.success ? classify(rec.data).status : 'unrecorded'};
    }) : {ok: false, fails: [`media/shots.json does not parse: ${list.error.issues[0]?.message}`]})];
  } else out.media = [shotsGate(null)];
  const parsed = rawSb ? Storyboard.safeParse(rawSb) : null;
  if (!parsed?.success) return out;
  const sb = parsed.data;
  if (!sb.meta.screenText && ch.screenText === 'base') sb.meta.screenText = 'base';
  // Picture stage: every number spoken or shown in a scene has a claim for that scene (the storyboard half of the fact check).
  const sheet = ClaimsSheet.safeParse(readJsonSafe(join(root, ch.paths.videos, slug, 'claims.json')));
  if (sheet.success) {
    try {
      const bad = factCheck(sb, sheet.data, {stage: 'draft', langs: [sb.meta.base ?? ch.baseLanguage], rules: ch.factcheck})
        .filter((i) => i.level === 'error' && ['NUMBER_UNSOURCED', 'DATA_UNSOURCED', 'CLAIM_UNKNOWN_SCENE'].includes(i.code));
      const fails = bad.map((i) => `${i.scene ?? i.claim ?? ''}: ${i.message}`);
      (out.visuals ??= []).push({at: 'visuals', ok: !bad.length, fails, estimated: false,
        fix: bad.length ? {step: 'visuals', instruction: `Numbers in the storyboard must each have a claim for their scene. In claims.json add the scene id to the claim's "scenes", or fix the number to match the claim. Numbers of a worked example (toy arithmetic like 7^x mod 15) are not facts: list them in claims.json "exempt" as {"scene": "<id>", "value": <n>, "reason": "worked example"}.\n${fails.map((f) => `- ${f}`).join('\n')}`} : null, ...(bad.length && bad.every((x) => x.scene) ? {scenes: [...new Set(bad.map((x) => x.scene!))]} : {})});
    } catch { /* a storyboard the checker can't read: vp check reports it */ }
  }
  const std = standardFor(ch.standard, {width: sb.meta.width, height: sb.meta.height});
  const base = sb.meta.base ?? ch.baseLanguage;
  // Every language the video ships, not only the base: Hindi and Telugu speak longer than English (estimateVoice rates),
  // so beats that fit English fail at Voice and send Visuals back for a whole second run.
  for (const lang of [base, ...langs.filter((l) => l !== base)]) {
    try { (out.visuals ??= []).push(paceGate(buildPlan(sb, lang, null), std, {estimated: true, at: 'visuals', ...(lang === base && langs.length < 2 ? {} : {lang})})); } catch { /* storyboard the plan can't read: vp validate reports it */ }
  }
  // Meaning-driven motion: every act's actor is in the cast and its cue is said in its scene (draft voice when there is one).
  if (sb.cast && sb.scenes.some((x) => x.acts?.length)) {
    try {
      const man = readJsonSafe(join(root, ch.remotion.publicDir, 'voice', slug, base, 'manifest.json'));
      const pub = join(root, ch.remotion.publicDir);
      const plan = buildPlan(sb, base, man ?? null);
      (out.visuals ??= []).push(actsGate(checkActs(plan.scenes, sb, plan.fps, (f) => existsSync(join(pub, f))), !man));
    } catch { /* storyboard the plan can't read: vp validate reports it */ }
  }
  // Picture stage: the library is actually used (grounds per section, layout spread, real media), and every media file is licensed.
  (out.visuals ??= []).push(varietyGate(checkVariety(sb, std.variety), libraryCatalogue(ch), describeUsage(libraryUsage(sb, ch))));
  const refs = mediaRefs(sb);
  // Fit pass: every image shown was looked at for its own scene (the Media step's shots.json carries the checks).
  const fitList = ShotList.safeParse(readJsonSafe(join(root, ch.paths.videos, slug, 'media', 'shots.json')));
  if (refs.length && sb.scenes.length >= 12) (out.visuals ??= []).push(fitGate(checkFit(fitList.success ? fitList.data : null, refs)));
  if (refs.length) {
    const pub = join(root, ch.remotion.publicDir);
    (out.visuals ??= []).push(mediaGate(checkMedia(refs, (p) => {
      if (!existsSync(join(pub, p))) return {exists: false};
      const rec = join(pub, dirname(p), basename(p).replace(/\.[^.]+$/, '') + '.json');
      if (!existsSync(rec)) return {exists: true};
      const r = MediaRecord.safeParse(readJsonSafe(rec));
      return r.success ? {exists: true, record: r.data} : {exists: true, error: `${basename(rec)}: invalid record`};
    })));
  }
  // Localize: every other language's narration is IN storyboard.json (Voice and Render read only that file).
  const missing = langs.filter((l) => l !== base).map((l) => ({l, ids: sb.scenes.filter((s) => s.narration?.[base] && !s.narration?.[l]).map((s) => s.id)})).filter((x) => x.ids.length);
  if (langs.some((l) => l !== base)) out.localize = [{at: 'localize', ok: !missing.length, estimated: false,
    fails: missing.map((m) => `${m.l}: no narration in storyboard.json for ${m.ids.length} of ${sb.scenes.length} scenes (${m.ids.slice(0, 5).join(', ')}${m.ids.length > 5 ? ', …' : ''})`),
    fix: missing.length ? {step: 'localize', instruction: `storyboard.json is missing the ${missing.map((m) => m.l).join('/')} narration and text (Voice would read English). Re-draft the scenes that changed and run merge.py: it writes the translations into storyboard.json itself. Check every scene has narration.<lang> before you finish.`} : null, ...(missing.length ? {scenes: [...new Set(missing.flatMap((m) => m.ids))]} : {})}];
  for (const lang of langs) {
    const man = readJsonSafe(join(root, ch.remotion.publicDir, 'voice', slug, lang, 'manifest.json'));
    if (man?.scenes && lang !== base && NON_LATIN.has(lang.split('-')[0])) {
      // The voice must speak this language: a manifest of Latin words means it read the base-language text.
      const text = Object.values(man.scenes as Record<string, {words?: {text: string}[]}>).flatMap((s) => s.words ?? []).map((w) => w.text).join('');
      const letters = (text.match(/\p{L}/gu) ?? []).length, latin = (text.match(/\p{Script=Latin}/gu) ?? []).length;
      const share = letters ? latin / letters : 0;
      if (letters) (out.voice ??= []).push({at: 'voice', lang, ok: share <= 0.5, estimated: false,
        fails: share > 0.5 ? [`the ${lang} voice speaks ${Math.round(share * 100)}% Latin letters: it read the ${base} text`] : [],
        fix: share > 0.5 ? {step: 'voice', instruction: `Re-voice ${lang} from storyboard.json narration.${lang}.`} : null});
    }
    if (man?.scenes) {
      // Voice first: before Visuals the storyboard is the beat sheet's seed (Draft scenes), so only the speech is checked here.
      const seeded = sb.scenes.some((x) => x.component === 'Draft');
      try { (out.voice ??= []).push(paceGate(buildPlan(sb, lang, man), std, {estimated: false, at: 'voice', lang, freeVoice: FREE_PROVIDERS.has(String(man.provider)), speechOnly: seeded})); } catch { /* idem */ }
    }
    const st = readJsonSafe(join(root, ch.paths.out, slug, lang, 'stills-standard.json'));
    if (st && typeof st.ok === 'boolean' && Array.isArray(st.fails)) (out.stills ??= []).push({at: 'stills', lang, ok: st.ok, fails: st.fails.map(String), estimated: false, fix: st.fix ?? null});
    const med = readJsonSafe(join(root, ch.paths.out, slug, lang, 'stills-media.json'));
    if (med && typeof med.ok === 'boolean' && Array.isArray(med.fails)) (out.stills ??= []).push({at: 'stills', lang, ok: med.ok, fails: med.fails.map(String), estimated: false, fix: med.fix ?? null, ...(Array.isArray(med.scenes) ? {scenes: med.scenes.map(String)} : {})});
    const pics = readJsonSafe(join(root, ch.paths.out, slug, lang, 'stills-pictures.json'));
    if (pics && typeof pics.ok === 'boolean' && Array.isArray(pics.fails)) (out.stills ??= []).push({at: 'stills', lang, ok: pics.ok, fails: pics.fails.map(String), estimated: false, fix: pics.fix ?? null, ...(Array.isArray(pics.scenes) ? {scenes: pics.scenes.map(String)} : {})});
    const txt = readJsonSafe(join(root, ch.paths.out, slug, lang, 'stills-text.json'));
    if (txt && typeof txt.ok === 'boolean' && Array.isArray(txt.fails)) (out.stills ??= []).push({at: 'stills', lang, ok: txt.ok, fails: txt.fails.map(String), estimated: false, fix: txt.fix ?? null, ...(Array.isArray(txt.scenes) ? {scenes: txt.scenes.map(String)} : {})});
    const pace = readJsonSafe(join(root, ch.paths.out, slug, lang, 'stills-pace.json'));
    if (pace && typeof pace.ok === 'boolean' && Array.isArray(pace.fails)) (out.stills ??= []).push({at: 'stills', lang, ok: pace.ok, fails: pace.fails.map(String), estimated: false, fix: pace.fix ?? null});
    // Watch: the blind panel's result (vp watch-gate); failing sections name their scenes, so Visuals' fix is scoped.
    const watched = readJsonSafe(join(root, ch.paths.out, slug, lang, 'watch.json'));
    if (watched && typeof watched.ok === 'boolean' && Array.isArray(watched.sections)) (out.watch ??= []).push(watchGate({...watched, lang}));
  }
  return out;
};

const vars = (ch: Channel, slug: string, lang?: string) => ({videos: ch.paths.videos, out: ch.paths.out, public: ch.remotion.publicDir, slug, lang});

/** Big media files are fingerprinted by size + mtime instead of content (renders are 30+ MB). */
const fp = (root: string, files: string[]) =>
  fingerprint(files.filter((f) => statSync(join(root, f)).size <= 5e6).map((f) => join(root, f)),
    files.filter((f) => statSync(join(root, f)).size > 5e6).map((f) => { const s = statSync(join(root, f)); return `${f}:${s.size}:${s.mtimeMs}`; }));

export const stepState = (root: string, ch: Channel, slug: string, langs: string[], step: StepDef, approvals: Approvals, comments: Comment[], checks?: GateCheck[], langsChosen = false): StepState => {
  const outputs: OutputFile[] = [];
  const missing: string[] = [];
  for (const o of step.outputs) {
    for (const lang of o.perLang ? langs : [undefined]) {
      const candidates = (Array.isArray(o.path) ? o.path : [o.path]).map((p) => fillPath(p, vars(ch, slug, lang)));
      const found = candidates.map((c) => expand(root, c)).find((f) => f.length) ?? [];
      if (!found.length) missing.push(candidates[0]);
      for (const f of found) { const s = statSync(join(root, f)); outputs.push({label: o.label, kind: o.kind, path: f, lang, mtime: s.mtimeMs, size: s.size}); }
    }
  }
  const print = fp(root, outputs.map((o) => o.path));
  const decision = approvals.steps[step.id];
  // One language chosen for this video (video.json) skips Localize even on a multi-language channel.
  const skip = step.multiLangOnly && (ch.languages.length < 2 || langsChosen) && langs.length < 2;
  const d: DecisionState = decisionState(decision, print);
  // The studio's starter brief (New video) is a placeholder, not the Topic step's work.
  const starter = step.id === 'topic' && outputs.length === 1 && readFileSync(join(root, outputs[0].path), 'utf8').includes(STARTER_MARK);
  // Voice first: a storyboard with Draft scenes is the beat sheet's seed (Voice wrote it), not Visuals' work.
  const seeded = step.id === 'visuals' && outputs.some((o) => o.path.endsWith('storyboard.json') && /"component":\s*"Draft"/.test(readFileSync(join(root, o.path), 'utf8')));
  const status: StepStatus = skip ? 'skip' : d !== 'none' ? d : outputs.length && !starter && !seeded ? 'review' : 'todo';
  return {
    id: step.id, name: step.name, runner: step.runner, skill: step.skill, vp: step.vp, gate: step.gate,
    status, decision, fingerprint: print, outputs, missing,
    openComments: comments.filter((c) => c.step === step.id && c.status !== 'resolved').length,
    updated: outputs.length ? Math.max(...outputs.map((o) => o.mtime)) : undefined,
    ...(STANDARD_STEPS.includes(step.id) ? {standard: standardResult(root, ch, slug, langs)} : {}),
    ...(checks?.length ? {checks} : {}),
    stage: step.stage, needs: step.needs, ...(step.lane ? {lane: true} : {}),
  };
};

export type SceneState = {
  id: string; section?: string; component: string; note?: string;
  /** As spoken / shown: quantities expanded, markers removed. */
  narration: Record<string, string>; text: Record<string, Record<string, string>>;
  stills: Record<string, string[]>; audio: Record<string, {path: string; durationSec?: number}>;
  timing: Record<string, {from: number; seconds: number}>;
  fingerprint: string; decision?: Approvals['scenes'][string]; status: DecisionState; comments: number;
};

/**
 * When a step's work last really changed: the time its fingerprint changed, not the newest file time. A later step
 * that touches a shared file without changing what counts (Visuals adds scene links to claims.json, which the
 * fingerprint ignores) then no longer makes everything after Research look out of date. Kept in
 * <out>/<slug>/studio/changed.json; lane steps keep per-language file times.
 */
const contentTimes = (root: string, ch: Channel, slug: string, steps: StepState[]) => {
  const file = join(root, ch.paths.out, slug, 'studio', 'changed.json');
  const rec: Record<string, {fp: string; at: number}> = readJsonSafe(file) ?? {};
  let dirty = false;
  for (const s of steps) {
    if (s.lane || s.updated === undefined) continue;
    const r = rec[s.id];
    if (r && r.fp === s.fingerprint) s.updated = r.at;
    else { rec[s.id] = {fp: s.fingerprint, at: s.updated}; dirty = true; }
  }
  if (dirty) { try { mkdirSync(dirname(file), {recursive: true}); writeJson(file, rec); } catch { /* read-only checkout: file times it is */ } }
};

export const videoState = (root: string, ch: Channel, slug: string) => {
  const vdir = join(ch.paths.videos, slug);
  const sb = readJsonSafe(join(root, vdir, 'storyboard.json'));
  const conf = readVideoConf(join(root, vdir));
  const langs: string[] = videoLanguages(ch, conf, sb?.meta?.langs);
  const base: string = sb?.meta?.base ?? ch.baseLanguage;
  const approvals = readApprovals(join(root, vdir, 'approvals.json'));
  const comments = readComments(join(root, vdir, 'comments.json')).comments;
  const early = earlyChecks(root, ch, slug, langs, sb);
  const steps = STEPS.map((s) => stepState(root, ch, slug, langs, s, approvals, comments, early[s.id], !!conf.languages));
  contentTimes(root, ch, slug, steps);

  const plans: Record<string, any> = {};
  const manifests: Record<string, any> = {};
  for (const l of langs) {
    plans[l] = readJsonSafe(join(root, ch.paths.out, slug, l, 'plan.json'));
    manifests[l] = readJsonSafe(join(root, ch.remotion.publicDir, 'voice', slug, l, 'manifest.json'));
  }
  // Show what the viewer hears and reads: quantities expanded ({q:key} -> "20,200 km"), markers removed.
  configureQuantities({units: ch.units, locales: ch.locales, country: ch.audience.country});
  const qs = sb?.quantities ?? {};
  const said = (t: string, l: string) => { try { return stripMarkers(expandNarration(t, l, qs)); } catch { return t; } };
  const shown = (t: string, l: string) => { try { return expandText(t, l, qs); } catch { return t; } };
  const scenes: SceneState[] = (sb?.scenes ?? []).map((s: any) => {
    const stills: SceneState['stills'] = {};
    const audio: SceneState['audio'] = {};
    const timing: SceneState['timing'] = {};
    for (const l of langs) {
      stills[l] = ['a', 'b'].map((k) => join(ch.paths.out, slug, l, 'stills', `${s.id}-${k}.png`)).filter((f) => existsSync(join(root, f)));
      const m = manifests[l]?.scenes?.[s.id];
      if (m?.file && existsSync(join(root, ch.remotion.publicDir, m.file))) audio[l] = {path: join(ch.remotion.publicDir, m.file), durationSec: m.durationSec};
      const p = plans[l]?.scenes?.find((x: any) => x.id === s.id);
      if (p) timing[l] = {from: p.from / plans[l].fps, seconds: p.durationInFrames / plans[l].fps};
    }
    const print = sceneFingerprint(s);
    const decision = approvals.scenes[s.id];
    return {
      id: s.id, section: s.section, component: s.component, note: s.note,
      narration: Object.fromEntries(Object.entries(s.narration ?? {}).map(([l, t]) => [l, said(String(t), l)])),
      text: Object.fromEntries(Object.entries(s.text ?? {}).map(([k, v]) => [k, Object.fromEntries(Object.entries(v as Record<string, string>).map(([l, t]) => [l, shown(String(t), l)]))])),
      stills, audio, timing,
      fingerprint: print, decision, status: decisionState(decision, print),
      comments: comments.filter((c) => c.scene === s.id && c.status !== 'resolved').length,
    };
  });

  // The Media step's shots for the studio's Shots view: file, licence record, and the scenes whose props name it.
  const shotList = ShotList.safeParse(readJsonSafe(join(root, vdir, 'media', 'shots.json')));
  const uses = sb ? mediaRefs(sb as never) : [];
  const shots: Api.ShotView[] | null = shotList.success ? shotList.data.shots.map((x) => {
    const file = x.pick ?? x.candidates[0];
    const rec = file ? MediaRecord.safeParse(readJsonSafe(join(root, ch.remotion.publicDir, dirname(file), basename(file).replace(/\.[^.]+$/, '') + '.json'))) : null;
    const r = rec?.success ? rec.data : undefined;
    return {scene: x.scene, need: x.need, kind: x.kind, ...(x.note ? {note: x.note} : {}), ...(file ? {file: join(ch.remotion.publicDir, file)} : {}), candidates: x.candidates,
      ...(r ? {title: r.title, provider: r.source.provider, sourceUrl: r.source.url, licence: r.licence, status: classify(r).status, credit: r.credit} : file ? {status: existsSync(join(root, ch.remotion.publicDir, file)) ? 'unrecorded' : 'missing'} : {}),
      usedBy: file ? [...new Set(uses.filter((u) => u.path === file || u.path.endsWith('/' + basename(file))).map((u) => u.scene))] : [],
      options: [...new Set([...x.candidates, ...(x.checks ?? []).map((c) => c.file)])].map((f) => { const c = x.checks?.find((k) => k.file === f); return {file: f, path: join(ch.remotion.publicDir, f), ...(c ? {score: c.score, ...(c.why ? {why: c.why} : {})} : {}), pick: f === file}; })
        .sort((a, b) => Number(b.pick) - Number(a.pick) || (b.score ?? -1) - (a.score ?? -1)),
      ...(x.fit ? {fit: x.fit} : {})};
  }) : null;

  const claimsFile = join(root, vdir, 'claims.json');
  const claims = readJsonSafe(claimsFile)?.claims ?? null;
  const gates = sb ? {
    script: sb.approved?.script ?? null, draft: sb.approved?.draft ?? null,
    narration: (() => { try { return narrationHash(sb); } catch { return null; } })(),
    paid: (() => { try { return paidGate(sb); } catch { return ['storyboard does not parse']; } })(),
  } : null;
  const docs = listFiles(root, vdir).filter((f) => /\.(md|json|png|jpe?g|webp|mp4|srt)$/i.test(f) && !/(approvals|comments)\.json$/.test(f));

  // Out of date: something a step was made from changed later (Autopilot reruns it; the page says why).
  const shape = {langs, base, steps} as unknown as Api.VideoState;
  for (const s of steps) { const src = outdatedBy(shape, s as unknown as Api.StepState); if (src) s.outdatedBy = src.id; }
  const staleDraft = staleDrafts(shape);
  const done = steps.filter((s) => s.status === 'approved' || s.status === 'skip').length;
  return {
    slug, dir: vdir,
    title: sb?.meta?.title?.[base] ?? titleFromBrief(root, vdir) ?? titleFromSlug(slug),
    langs, base, fps: sb?.meta?.fps ?? 30,
    hasStoryboard: !!sb,
    staleDraft,
    // Earlier renders per language, newest first (vp render keeps them in out/<slug>/<lang>/drafts/).
    drafts: Object.fromEntries(langs.map((l) => [l, listDrafts(join(root, ch.paths.out, slug, l)).map((d) => ({...d, path: relative(root, d.path), scores: d.scores && relative(root, d.scores)}))])),
    steps, scenes, claims, shots, gates, comments, docs,
    progress: {done, total: steps.length},
  };
};
export type VideoState = ReturnType<typeof videoState>;
// The browser app reads these shapes from api-types.ts: keep them in step (compile-time check).
type Assert<T extends U, U> = T;
export type _CheckVideo = Assert<VideoState, Omit<Api.VideoState, 'runs' | 'panels'>>;
export type _CheckSummary = Assert<ReturnType<typeof videoSummary>, Api.VideoSummary>;

export const videoSummary = (root: string, ch: Channel, slug: string) => {
  const v = videoState(root, ch, slug);
  // The step to look at next: something waiting for review, else the first step not started.
  const current = v.steps.find((s) => s.status === 'review' || s.status === 'changes' || s.status === 'stale') ?? v.steps.find((s) => s.status === 'todo');
  return {slug, title: v.title, langs: v.langs, progress: v.progress, current: current ? {id: current.id, name: current.name, status: current.status} : null,
    openComments: v.comments.filter((c) => c.status === 'open').length,
    updated: Math.max(0, ...v.steps.map((s) => s.updated ?? 0)),
    stage: (current?.stage ?? 'done') as Api.StageId | 'done',
    /** Set by the server from the Autopilot state (cli/studio.ts). */
    pilot: null as Api.AutopilotState['status'] | null};
};

const titleFromBrief = (root: string, vdir: string) => {
  const f = join(root, vdir, 'brief.md');
  if (!existsSync(f)) return null;
  const h = /^#\s+(.+)$/m.exec(readFileSync(f, 'utf8'));
  return h ? h[1].trim() : null;
};

const listFiles = (root: string, dir: string, depth = 3): string[] => {
  const abs = join(root, dir);
  if (!existsSync(abs) || depth < 0) return [];
  return readdirSync(abs, {withFileTypes: true}).filter((e) => !e.name.startsWith('.')).flatMap((e) =>
    e.isDirectory() ? listFiles(root, join(dir, e.name), depth - 1) : [join(dir, e.name)]);
};

/** A path inside the channel root that the app may serve or write. No dotfiles (.env), no escaping the root. */
export const safePath = (root: string, rel: string) => {
  const abs = resolve(root, rel);
  const r = relative(resolve(root), abs);
  if (r.startsWith('..') || r.split(/[\\/]/).some((p) => p.startsWith('.')) || resolve(root) === abs) return null;
  return abs;
};

/** A video with no title yet: "nuclear-sub-reactor" -> "Nuclear sub reactor" (the folder name, readable). */
export const titleFromSlug = (slug: string) => { const t = slug.replace(/[-_]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
