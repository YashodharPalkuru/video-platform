/**
 * vp variety <video>: the variety gate on the storyboard (grounds, layouts, transitions at section changes).
 * Exit 1 when it fails. Rules: channel.yaml standard.variety over the platform default (docs/standard.md §Variety).
 *   --json   machine-readable result (studio gates)
 *   --lang   which render plan gives scene times for the hook/ending rules (default en); out/<slug>/<lang>/plan.json,
 *            used only when its scenes match the storyboard's. Without one the hook is the first 2 scenes, the ending the last.
 */
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Storyboard} from '../src/schema/storyboard';
import {checkVariety, describeVariety, type SceneTiming} from '../src/standard/variety';
import {arg, fileArg} from './remotion';
import {loadChannel} from './channel';

const file = fileArg();
if (!file) { console.error('usage: vp variety <video-slug | path/storyboard.json> [--json]'); process.exit(2); }
const ch = loadChannel();
const parsed = Storyboard.safeParse(JSON.parse(readFileSync(file, 'utf8')));
if (!parsed.success) { console.error(`${file}: not a valid storyboard (run vp validate)`); process.exit(2); }
/** Scene times from the last render/stills plan, when it is a plan of this storyboard. */
const planTiming = (): SceneTiming[] | undefined => {
  const f = join(ch.paths.out, parsed.data.meta.slug, arg('lang') ?? 'en', 'plan.json');
  if (!existsSync(f)) return undefined;
  try {
    const p = JSON.parse(readFileSync(f, 'utf8')) as {fps: number; scenes: {id: string; from: number; durationInFrames: number}[]};
    if (p.scenes.map((s) => s.id).join() !== parsed.data.scenes.map((s) => s.id).join()) return undefined;
    return p.scenes.map((s) => ({id: s.id, from: s.from / p.fps, to: (s.from + s.durationInFrames) / p.fps}));
  } catch { return undefined; }
};
const timing = planTiming();
const r = checkVariety(parsed.data, ch.standard.variety, timing);
if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
else {
  console.log(describeVariety(r));
  if (!timing) console.log('  (no render plan matching this storyboard: hook = first 2 scenes, ending = last scene)');
  for (const f of r.fails) console.log(`  FAIL  ${f}`);
  for (const a of r.advice ?? []) console.log(`  advice  ${a} (not blocking: the Visuals reviewer decides)`);
}
process.exit(r.ok ? 0 : 1);
