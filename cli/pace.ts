/**
 * vp pace <video>: the pace check on the storyboard, before any voice or render: the longest stretch in each scene
 * with no new visual beat, against the channel's standard (pace.maxBeatGapS). It is the same check the studio and
 * Autopilot run on a storyboard at the Visuals step (src/standard/early.ts paceGate, estimated timing), so a
 * storyboard that passes here is not sent back for pace. Exit 1 when it fails.
 *   --lang hi   one language only (default: every language of the video, as the studio gate checks each)
 *   --all       list every scene, not only the failing ones
 *   --json      machine-readable result
 */
import {readFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {readVideoConf, videoLanguages} from '../src/studio/video-langs';
import {buildPlan} from '../src/engine/plan';
import {Storyboard} from '../src/schema/storyboard';
import {standardFor} from '../src/standard';
import {beatGaps, PACE_RULE, paceGate} from '../src/standard/early';
import {arg, fileArg} from './remotion';
import {loadChannel} from './channel';

const file = fileArg();
if (!file) { console.error('usage: vp pace <video-slug | path/storyboard.json> [--lang en] [--all] [--json]  (every language of the video unless --lang)'); process.exit(2); }
const ch = loadChannel();
const parsed = Storyboard.safeParse(JSON.parse(readFileSync(file, 'utf8')));
if (!parsed.success) { console.error(`${file}: not a valid storyboard (run vp validate)`); process.exit(2); }
const sb = parsed.data;
const base = sb.meta.base ?? ch.baseLanguage;
// Every language the video ships unless --lang names one: Hindi and Telugu speak longer than English, and the studio's gate checks each.
const vdir = dirname(file);
const langs = arg('lang') ? [arg('lang')!] : [base, ...videoLanguages(ch, readVideoConf(vdir), sb.meta.langs).filter((l: string) => l !== base)];
const std = standardFor(ch.standard, {width: sb.meta.width, height: sb.meta.height});
const max = std.pace.maxBeatGapS;
let allOk = true;
const json: unknown[] = [];
for (const lang of langs) {
  const plan = buildPlan(sb, lang, null);
  const gate = paceGate(plan, std, {estimated: true, at: 'visuals', lang});
  const gaps = beatGaps(plan);
  allOk = allOk && gate.ok;
  if (process.argv.includes('--json')) { json.push({ok: gate.ok, limit: max, lang, scenes: gaps.map((g) => ({...g, ok: g.seconds <= max})), failing: gate.scenes ?? []}); continue; }
  const bad = gaps.filter((g) => g.seconds > max);
  console.log(`pace (${lang}, timing estimated from the narration): limit ${max}s without a new visual beat · ${gaps.length - bad.length} of ${gaps.length} scenes pass`);
  for (const g of process.argv.includes('--all') ? gaps : bad) console.log(`  ${g.seconds > max ? 'FAIL' : 'ok  '}  ${g.id.padEnd(12)} longest gap ${g.seconds}s${g.from ? ` from ${g.from}s` : ''} · scene ${g.sceneSeconds}s`);
  const note = gate.summary ?? gate.fix?.instruction.match(/\d+ time entr[^.]*\./)?.[0];
  if (note) console.log(`  note: ${note}`);
}
if (process.argv.includes('--json')) console.log(JSON.stringify(json.length === 1 ? json[0] : json, null, 2));
else if (!allOk) console.log(`\n${PACE_RULE}\nFix: give each failing scene more beats that show something new (tied to narration markers, builds, counters, sound cues) or split it. Do not change the narration.`);
process.exit(allOk ? 0 : 1);
