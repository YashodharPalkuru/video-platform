import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {isSoundRef, resolveSound} from '../src/audio/mix';
import {validateStoryboard} from '../src/engine/validate';
import {fileArg} from './remotion';
import {loadChannel, loadRegistry, PUBLIC} from './channel';
const file = fileArg();
if (!file) { console.error('usage: vp validate <video-slug | path/storyboard.json>'); process.exit(2); }
const ch = loadChannel();
const r = validateStoryboard(JSON.parse(readFileSync(file, 'utf8')), await loadRegistry(), ch.languages, ch.transitions, ch.baseLanguage);
const issues = r.issues;
// Sounds: every sfx / music bed is a channel.yaml sounds id, a file under public/, or an https URL.
if (r.storyboard) {
  const refs = [...(r.storyboard.music ? [['music.bed', r.storyboard.music.bed]] : []), ...r.storyboard.scenes.flatMap((s) => (s.sfx ?? []).map((x, i) => [`scene ${s.id}.sfx[${i}]`, x.sound]))];
  for (const [where, snd] of refs) {
    if (!isSoundRef(snd, ch.sounds)) issues.push({level: 'error', where, msg: `sound "${snd}" is not in channel.yaml sounds (${Object.keys(ch.sounds).join(', ') || 'none'}) and is not a file or https URL`});
    else { const f = resolveSound(snd, ch.sounds).src; if (!/^https:/.test(f) && !existsSync(join(PUBLIC(), f))) issues.push({level: 'warn', where, msg: `${f} not found in ${PUBLIC()}/`}); }
  }
}
const ok = !issues.some((i) => i.level === 'error');
for (const i of issues) console.log(`${i.level === 'error' ? 'ERROR' : 'warn '}  ${i.where}: ${i.msg}`);
console.log(ok ? `OK  ${file} (${issues.length} warnings)` : `FAILED  ${file}`);
process.exit(ok ? 0 : 1);
