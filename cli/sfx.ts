/**
 * vp sfx <video>: sound tied to the picture. Lists one proposed cue per visible event (a transition, a card landing,
 * a marker drawing) that has no sound yet, and which sound roles the channel has no file for.
 *   --write   add the proposals the channel has sounds for to storyboard.json
 *   --json    machine-readable
 *   --roles   list the sound roles and what each is for
 */
import {readFileSync, writeFileSync} from 'node:fs';
import {Storyboard} from '../src/schema/storyboard';
import {applySfx, soundStats, suggestSfx, SOUND_ROLES} from '../src/audio/cues';
import {fileArg} from './remotion';
import {loadChannel} from './channel';

if (process.argv.includes('--roles')) { for (const [k, v] of Object.entries(SOUND_ROLES)) console.log(`${k.padEnd(8)} ${v}`); process.exit(0); }
const file = fileArg();
if (!file) { console.error('usage: vp sfx <video-slug | path/storyboard.json> [--write] [--json] | vp sfx --roles'); process.exit(2); }
const ch = loadChannel();
const raw = JSON.parse(readFileSync(file, 'utf8'));
if (!Storyboard.safeParse(raw).success) { console.error(`${file}: not a valid storyboard (run vp validate)`); process.exit(2); }
const proposals = suggestSfx(raw);
const have = proposals.filter((p) => p.sound in ch.sounds); const missing = [...new Set(proposals.filter((p) => !(p.sound in ch.sounds)).map((p) => p.sound))];
if (process.argv.includes('--write')) {
  const r = applySfx(raw, proposals, ch.sounds);
  if (r.added) writeFileSync(file, JSON.stringify(raw, null, 2) + '\n');
  console.log(`added ${r.added} cue${r.added === 1 ? '' : 's'} to ${file}`);
}
const stats = soundStats(raw);
if (process.argv.includes('--json')) console.log(JSON.stringify({stats, proposals, missing}, null, 2));
else {
  console.log(`sound: ${stats.cues} cues in ${stats.scenesWithSfx} of ${stats.scenes} scenes; ${stats.transitionsWithSound.length} of ${stats.transitions} transitions have a sound`);
  if (!process.argv.includes('--write')) for (const p of have) console.log(`  + ${p.scene}  ${p.sound} at ${p.at}  (${p.why})`);
  if (missing.length) console.log(`  no sound in channel.yaml for: ${missing.join(', ')} (add under sounds:, see vp sfx --roles)`);
}
