/**
 * vp scenes [status]           is the channel's scenes project (Remotion) ready to render?
 * vp scenes setup [--3d] [--kit]  make it ready: the project (templates/scenes) when there is none, the 3D packages
 *                              with --3d, the video kit with --kit (video-core/math/geo: maths, maps, 3D surfaces,
 *                              physics; implies --3d), npm install, Remotion's browser. Safe to run again.
 * vp scenes list [style] [--intent <i>]  the kit's library scenes: what each fits, its intents, length and the props it
 *                              reads (a shot's library.props must give every text field, or the scene shows its demo words).
 * The project is scenes/ in the channel, or channel.yaml explainer.scenes. See src/scaffold/scenes.ts.
 */
import {loadChannel} from './channel';
import {platformPins, platformRoot} from '../src/scaffold/channel';
import {ensureScenes, kitMissing, linkSceneMedia, scenesDir, scenesState} from '../src/scaffold/scenes';

import {libraryScenes} from '../src/styles/scene-contract';
import {SCENE_ITEMS} from '../src/styles/scene-items';

const argv = process.argv.slice(2);
const sub = argv.find((a) => !a.startsWith('--')) ?? 'status';
if (sub === 'list') {
  // The planner's menu: pick a scene per beat by what it fits and the beat's intent, then fill every field it reads.
  const style = argv.filter((a) => !a.startsWith('--'))[1], ii = argv.indexOf('--intent'), intent = ii >= 0 ? argv[ii + 1] : undefined;
  const rows = libraryScenes(style).filter(([, c]) => !intent || c.intents.includes(intent));
  if (!rows.length) { console.error(`no library scenes${style ? ` for ${style}` : ''}${intent ? ` with intent ${intent}` : ''}`); process.exit(1); }
  for (const [k, c] of rows) {
    const reads = Object.entries(c.reads ?? {}).map(([f, d]) => (typeof d === 'string' && d ? `${f} (demo "${d}")` : typeof d === 'number' && d > 1 ? `${f} (${d})` : f));
    console.log(`${k.padEnd(34)} ${String(c.seconds).padStart(4)} s  ${c.intents.join('/').padEnd(18)} ${c.fits}\n${' '.repeat(42)}reads: ${reads.join(', ') || '-'}`);
    for (const f of SCENE_ITEMS[k]?.forms ?? []) console.log(`${' '.repeat(42)}item "${f.form}": ${f.what}`);
  }
  console.log(`\n${rows.length} scene${rows.length > 1 ? 's' : ''}. A shot plays one at the pace that fills its line (half to 1.5x its length).`);
  if (kitMissing(scenesDir(process.cwd(), loadChannel()))) console.log('NOT USABLE YET: the video kit is not installed in this channel (the owner runs vp scenes setup --kit). Keep the style of the channel (vp explainer style --use still works) and write own scenes in it.');
  process.exit(0);
}
const dir = scenesDir(process.cwd(), loadChannel());
const show = (s: ReturnType<typeof scenesState>) => {
  if (!s.project) { console.log(`no scenes project yet (${s.dir}): vp scenes setup makes one`); return; }
  console.log(`scenes project: ${s.dir}`);
  console.log(`  packages:  ${s.installed ? 'installed' : `missing ${s.missing.join(', ')}`}`);
  console.log(`  browser:   ${s.browser ? "Remotion's browser downloaded" : 'not downloaded'}`);
  console.log(`  3D:        ${s.threeD ? 'three.js + @remotion/three' : 'no (vp scenes setup --3d adds it)'}`);
  console.log(`  video kit: ${s.kit ? 'video-core, video-math, video-geo' : 'no (vp scenes setup --kit adds it)'}`);
};
if (sub === 'status') {
  const s = scenesState(dir);
  show(s);
  if (!s.installed || !s.browser) { console.log('\nnot ready: vp scenes setup'); process.exit(1); }
} else if (sub === 'setup') {
  show(ensureScenes(dir, {platform: platformRoot(), threeD: argv.includes('--3d') || argv.includes('--kit'), kit: argv.includes('--kit') ? platformPins().vp_scope : undefined}));
  const ch = loadChannel(), linked = linkSceneMedia(dir, ch.remotion.publicDir, (ch as unknown as {media?: {dir?: string}}).media?.dir ?? 'media');
  if (linked !== 'none') console.log(`  media:     channel media ${linked} (shots use "media/<file>" in images/hero)`);
  console.log('ok: ready to render scenes');
} else {
  console.error('usage: vp scenes [status] | vp scenes setup [--3d] [--kit]');
  process.exit(2);
}
