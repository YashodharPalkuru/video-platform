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
});
export const ShotList = z.object({video: z.string().optional(), shots: z.array(Shot)});
export type ShotList = z.infer<typeof ShotList>;

export const SHOT_RULES = {minCoverage: 0.35, perSection: true, maxPickReuse: 2, minCutouts: 2, minScreenshots: 0} as const;

const sectionOf = (id: string) => id.split('-')[0];

/** Pass/fail for the shot list: coverage of the video, every section, distinct picks, and every file present and cleared. */
export const checkShots = (list: ShotList, scenes: string[], file: (f: string) => {exists: boolean; status: string}, rules = SHOT_RULES) => {
  const fails: string[] = [];
  const found = list.shots.filter((s) => s.pick || s.candidates.length);
  const covered = new Set(found.map((s) => s.scene));
  const unknown = [...new Set(list.shots.map((s) => s.scene).filter((s) => scenes.length && !scenes.includes(s)))];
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
  const files = [...new Set(found.flatMap((s) => [...(s.pick ? [s.pick] : []), ...s.candidates]))];
  for (const f of files) {
    const r = file(f);
    if (!r.exists) fails.push(`${f}: file missing`);
    else if (r.status === 'block' || r.status === 'unrecorded' || r.status === 'invalid') fails.push(`${f}: ${r.status} (needs an ok licence record)`);
  }
  return {ok: fails.length === 0, fails, stats: {shots: list.shots.length, scenes: scenes.length, scenesCovered: covered.size, coverage, sections: sections.length, sectionsCovered: sections.length - missing.length, files: files.length}};
};
