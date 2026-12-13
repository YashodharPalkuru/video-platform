import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {isSoundRef, resolveSound} from '../src/audio/mix';
import {validateStoryboard} from '../src/engine/validate';
import {fileArg} from './remotion';
import {loadChannel, loadRegistry, PUBLIC} from './channel';
import {assetRefs, missingAssets} from '../src/assets/missing';
import {knownAssetNames} from './assets-channel';
import {checkVariety} from '../src/standard/variety';
import {buildPlan} from '../src/engine/plan';
import {checkActs} from '../src/engine/stage';
const file = fileArg();
if (!file) { console.error('usage: vp validate <video-slug | path/storyboard.json>'); process.exit(2); }
const ch = loadChannel();
const r = validateStoryboard(JSON.parse(readFileSync(file, 'utf8')), await loadRegistry(), ch.languages, ch.transitions, ch.baseLanguage, ch.grounds);
const issues = r.issues;
// Sounds: every sfx / music bed is a channel.yaml sounds id, a file under public/, or an https URL.
if (r.storyboard) {
  const refs = [...(r.storyboard.music ? [['music.bed', r.storyboard.music.bed]] : []), ...r.storyboard.scenes.flatMap((s) => (s.sfx ?? []).map((x, i) => [`scene ${s.id}.sfx[${i}]`, x.sound]))];
  for (const [where, snd] of refs) {
    if (!isSoundRef(snd, ch.sounds)) issues.push({level: 'error', where, msg: `sound "${snd}" is not in channel.yaml sounds (${Object.keys(ch.sounds).join(', ') || 'none'}) and is not a file or https URL`});
    else { const f = resolveSound(snd, ch.sounds).src; if (!/^https:/.test(f) && !existsSync(join(PUBLIC(), f))) issues.push({level: 'warn', where, msg: `${f} not found in ${PUBLIC()}/`}); }
  }
}
// Icons and other named assets: each must be a kit name or a saved channel asset (checked when the registry exports iconNames).
if (r.storyboard) {
  const {names, kit} = await knownAssetNames();
  if (kit) for (const m of missingAssets(assetRefs(r.storyboard, ch.assets.refs), names)) issues.push({level: 'warn', where: `scene ${m.scene}.props.${m.path}`, msg: `asset "${m.name}" is not in the kit or the channel's assets (vp asset new ${m.name} --desc "...")`});
}
// Variety (grounds, layouts, transitions at sections): shown here as warnings; `vp variety` is the blocking gate.
if (r.storyboard) {
  const v = checkVariety(r.storyboard, ch.standard.variety);
  for (const f of v.fails) issues.push({level: 'warn', where: 'variety', msg: f});
}
// Meaning-driven motion: cast and acts against the voice (draft voice when present, else estimated timing).
if (r.storyboard?.cast && r.storyboard.scenes.some((x) => x.acts?.length)) {
  const sb = r.storyboard; const lang = sb.meta.base ?? ch.baseLanguage;
  const mf = join(PUBLIC(), 'voice', sb.meta.slug, lang, 'manifest.json');
  const plan = buildPlan(sb, lang, existsSync(mf) ? JSON.parse(readFileSync(mf, 'utf8')) : null);
  const a = checkActs(plan.scenes, sb, plan.fps, (f) => existsSync(join(PUBLIC(), f)));
  for (const f of a.fails) issues.push({level: existsSync(mf) ? 'error' : 'warn', where: 'acts', msg: f});
  for (const w of a.warnings) issues.push({level: 'warn', where: 'acts', msg: w});
}
const ok = !issues.some((i) => i.level === 'error');
for (const i of issues) console.log(`${i.level === 'error' ? 'ERROR' : 'warn '}  ${i.where}: ${i.msg}`);
console.log(ok ? `OK  ${file} (${issues.length} warnings)` : `FAILED  ${file}`);
process.exit(ok ? 0 : 1);
