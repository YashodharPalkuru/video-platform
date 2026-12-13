/**
 * vp pace <video>: the pace check on the storyboard, before any voice or render: the longest stretch in each scene
 * with no new visual beat, against the channel's standard (pace.maxBeatGapS). It is the same check the studio and
 * Autopilot run on a storyboard at the Visuals step (src/standard/early.ts paceGate, estimated timing), so a
 * storyboard that passes here is not sent back for pace. Exit 1 when it fails.
 *   --lang hi   another language's narration (default: the base language)
 *   --all       list every scene, not only the failing ones
 *   --json      machine-readable result
 */
import {readFileSync} from 'node:fs';
import {buildPlan} from '../src/engine/plan';
import {Storyboard} from '../src/schema/storyboard';
import {standardFor} from '../src/standard';
import {beatGaps, PACE_RULE, paceGate} from '../src/standard/early';
import {arg, fileArg} from './remotion';
import {loadChannel} from './channel';

const file = fileArg();
if (!file) { console.error('usage: vp pace <video-slug | path/storyboard.json> [--lang en] [--all] [--json]'); process.exit(2); }
const ch = loadChannel();
const parsed = Storyboard.safeParse(JSON.parse(readFileSync(file, 'utf8')));
if (!parsed.success) { console.error(`${file}: not a valid storyboard (run vp validate)`); process.exit(2); }
const sb = parsed.data;
const lang = arg('lang') ?? sb.meta.base ?? ch.baseLanguage;
const std = standardFor(ch.standard, {width: sb.meta.width, height: sb.meta.height});
const plan = buildPlan(sb, lang, null);
const gate = paceGate(plan, std, {estimated: true, at: 'visuals', lang});
const gaps = beatGaps(plan);
const max = std.pace.maxBeatGapS;
if (process.argv.includes('--json')) console.log(JSON.stringify({ok: gate.ok, limit: max, lang, scenes: gaps.map((g) => ({...g, ok: g.seconds <= max})), failing: gate.scenes ?? []}, null, 2));
else {
  const bad = gaps.filter((g) => g.seconds > max);
  console.log(`pace (${lang}, timing estimated from the narration): limit ${max}s without a new visual beat · ${gaps.length - bad.length} of ${gaps.length} scenes pass`);
  for (const g of process.argv.includes('--all') ? gaps : bad) console.log(`  ${g.seconds > max ? 'FAIL' : 'ok  '}  ${g.id.padEnd(12)} longest gap ${g.seconds}s${g.from ? ` from ${g.from}s` : ''} · scene ${g.sceneSeconds}s`);
  if (bad.length) console.log(`\n${PACE_RULE}\nFix: give each failing scene more beats (time props tied to narration markers, builds, counters, sound cues) or split it. Do not change the narration.`);
}
process.exit(gate.ok ? 0 : 1);
