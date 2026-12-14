/**
 * The Media step's shot list (videos/<slug>/media/shots.json): for each scene that names something real, what to show
 * and the files found for it. Visuals builds the storyboard around these picks. Pure: no fs.
 */
import {z} from 'zod';

export const Shot = z.object({
  scene: z.string(),
  /** What the viewer should see, in a few words ("a real browser address bar with the padlock"). */
  need: z.string(),
  /** photo (object, place, person, document), screenshot (a real page or screen), cutout (object as a sticker), footage. */
  kind: z.enum(['photo', 'screenshot', 'cutout', 'footage', 'artwork', 'map']).default('photo'),
  /** Files under the public dir ("media/x.jpg"), best first. */
  candidates: z.array(z.string()).default([]),
  /** The one Visuals should use (default: the first candidate). */
  pick: z.string().optional(),
  /** Why nothing was found, when candidates is empty. */
  note: z.string().optional(),
  /**
   * The vision check: someone looked at each candidate next to the scene's line. score 0-10 = how plainly it shows what
   * the line says (10: the exact thing; 6: clearly related; below 6: don't use). Best score first is the pick.
   */
  checks: z.array(z.object({file: z.string(), score: z.number().min(0).max(10), why: z.string().optional()})).optional(),
  /** Set by the fit pass after Visuals: how the pick sits in the scene's final layout ("fits" or what was changed). */
  fit: z.string().optional(),
});
export type Shot = z.infer<typeof Shot>;
export const ShotList = z.object({video: z.string().optional(), shots: z.array(Shot)});
export type ShotList = z.infer<typeof ShotList>;

export const SHOT_RULES = {minCoverage: 0.5, perSection: true, maxPickReuse: 2, minCutouts: 2, minScreenshots: 0, minCandidates: 2, minFit: 6} as const;
export type ShotRules = {minCoverage: number; perSection: boolean; maxPickReuse: number; minCutouts: number; minScreenshots: number; minCandidates: number; minFit: number};

const sectionOf = (id: string) => id.split('-')[0];

/** Pass/fail for the shot list: coverage of the video, every section, distinct picks, and every file present and cleared. */
export const checkShots = (list: ShotList, scenes: string[], file: (f: string) => {exists: boolean; status: string}, rules: ShotRules = SHOT_RULES) => {
  const fails: string[] = [];
  const found = list.shots.filter((s) => s.pick || s.candidates.length);
  // A shot for a scene Visuals split from a beat (mech-03b of mech-03) belongs to that beat while the storyboard has
  // the beat whole again (the script was re-synced, Visuals has not split it yet).
  const base = (id: string) => (scenes.includes(id) ? id : scenes.find((b) => id.startsWith(b) && /^[a-z]\d*$/.test(id.slice(b.length))) ?? id);
  const covered = new Set(found.map((s) => base(s.scene)));
  const unknown = [...new Set(list.shots.map((s) => base(s.scene)).filter((s) => scenes.length && !scenes.includes(s)))];
  if (unknown.length) fails.push(`shots for scenes the script does not have: ${unknown.join(', ')}`);
  const coverage = scenes.length ? [...covered].filter((s) => scenes.includes(s)).length / scenes.length : 0;
  // Short videos (Shorts, demos, or no scene list yet: under 12 scenes, as the variety gate) only need their files in order.
  const short = scenes.length < 12;
  if (scenes.length && !short && coverage < rules.minCoverage) fails.push(`real media found for ${covered.size} of ${scenes.length} scenes (${Math.round(coverage * 100)}%, need ${Math.round(rules.minCoverage * 100)}%+): add shots for scenes that name a real object, place, person, document or screen`);
  const sections = [...new Set(scenes.map(sectionOf))];
  const withShot = new Set([...covered].map(sectionOf));
  const missing = sections.filter((s) => !withShot.has(s));
  if (rules.perSection && !short && missing.length) fails.push(`no real media in section${missing.length > 1 ? 's' : ''} ${missing.join(', ')}`);
  const picks = found.map((s) => s.pick ?? s.candidates[0]);
  const use = picks.reduce<Record<string, number>>((m, f) => ((m[f] = (m[f] ?? 0) + 1), m), {});
  for (const [f, n] of Object.entries(use)) if (n > rules.maxPickReuse) fails.push(`${f} picked for ${n} scenes (max ${rules.maxPickReuse}): find different images`);
  const cutouts = found.filter((s) => s.kind === 'cutout').length;
  if (!short && cutouts < rules.minCutouts) fails.push(`${cutouts} cutouts (need ${rules.minCutouts}+): objects read best cut out as stickers (vp media cutout)`);
  // Every pick was looked at next to its line (vision check) and shows it plainly; the scene had options to choose from.
  const pickOf = (s: Shot) => s.pick ?? s.candidates[0];
  const unchecked = found.filter((s) => !s.checks?.some((c) => c.file === pickOf(s))).map((s) => s.scene);
  if (unchecked.length) fails.push(`picks nobody looked at: ${unchecked.slice(0, 12).join(', ')}${unchecked.length > 12 ? '...' : ''} (open each candidate next to the scene's line and record checks: [{file, score 0-10, why}])`);
  const weak = found.filter((s) => { const c = s.checks?.find((x) => x.file === pickOf(s)); return c && c.score < rules.minFit; }).map((s) => s.scene);
  if (weak.length) fails.push(`picks that don't plainly show their line (score under ${rules.minFit}): ${weak.join(', ')}: search again, or drop the shot and let Visuals draw it`);
  const thin = short ? [] : found.filter((s) => s.candidates.length < rules.minCandidates && !s.note).map((s) => s.scene);
  if (thin.length > found.length / 2) fails.push(`only one candidate for ${thin.length} of ${found.length} shots: keep ${rules.minCandidates}-3 options per scene so the best can be chosen (or say why in note)`);
  const files = [...new Set(found.flatMap((s) => [...(s.pick ? [s.pick] : []), ...s.candidates]))];
  for (const f of files) {
    const r = file(f);
    if (!r.exists) fails.push(`${f}: file missing`);
    else if (r.status === 'block' || r.status === 'unrecorded' || r.status === 'invalid') fails.push(`${f}: ${r.status} (needs an ok licence record)`);
  }
  return {ok: fails.length === 0, fails, stats: {shots: list.shots.length, scenes: scenes.length, scenesCovered: covered.size, coverage, sections: sections.length, sectionsCovered: sections.length - missing.length, files: files.length}};
};

/**
 * The fit pass (Visuals): every photo, screenshot or cutout the storyboard shows was looked at for THAT scene and plainly
 * shows its line. A file used in a scene needs a shot for that scene in shots.json whose checks score it minFit or more.
 */
export const checkFit = (list: ShotList | null, uses: {scene: string; path: string}[], rules: Pick<ShotRules, 'minFit'> = SHOT_RULES) => {
  const bare = (p: string) => p.replace(/^\/+/, '');
  const real = uses.filter((u) => /\.(jpe?g|png|webp|avif|gif|mp4|mov|webm)$/i.test(u.path) && !/(^|\/)(icons?|voice|sfx|music|fonts?)\//.test(u.path));
  const unchecked: string[] = [], weak: string[] = [];
  for (const u of real) {
    const shot = list?.shots.find((s) => s.scene === u.scene && s.checks?.some((c) => bare(c.file) === bare(u.path)));
    const c = shot?.checks?.find((x) => bare(x.file) === bare(u.path));
    if (!c) unchecked.push(`${u.scene} (${u.path})`);
    else if (c.score < rules.minFit) weak.push(`${u.scene} (${u.path}, ${c.score}/10)`);
  }
  const fails = [
    ...(unchecked.length ? [`media not checked for its scene: ${unchecked.slice(0, 10).join(', ')}${unchecked.length > 10 ? '...' : ''}`] : []),
    ...(weak.length ? [`media that doesn't plainly show its scene's line: ${weak.join(', ')}`] : []),
  ];
  return {ok: !fails.length, fails, scenes: [...new Set([...unchecked, ...weak].map((x) => x.split(' ')[0]))]};
};

/**
 * Swap a scene's picture (the Shots tab): the shot's pick becomes `file`, and in the storyboard that scene's props
 * that named the old pick now name `file`. Returns the new list and storyboard, or why it can't.
 */
export const swapPick = <SB extends {scenes: Array<{id: string; props?: unknown}>}>(list: ShotList, sb: SB | null, scene: string, file: string): {list: ShotList; sb: SB | null; replaced: number} | {error: string} => {
  const i = list.shots.findIndex((s) => s.scene === scene && (s.candidates.includes(file) || s.checks?.some((c) => c.file === file)));
  if (i < 0) return {error: `${file} is not a candidate for ${scene}`};
  const shot = list.shots[i];
  const old = shot.pick ?? shot.candidates[0];
  const next = {...list, shots: list.shots.map((s, k) => (k === i ? {...s, pick: file} : s))};
  if (!sb || !old || old === file) return {list: next, sb, replaced: 0};
  let replaced = 0;
  const swap = (v: unknown): unknown => {
    if (typeof v === 'string') { const bare = v.replace(/^\.?\//, ''); if (bare === old) { replaced++; return v.slice(0, v.length - bare.length) + file; } return v; }
    if (Array.isArray(v)) return v.map(swap);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]));
    return v;
  };
  return {list: next, sb: {...sb, scenes: sb.scenes.map((s) => (s.id === scene ? {...s, props: swap(s.props)} : s))}, replaced};
};
