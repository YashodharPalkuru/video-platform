/**
 * vp scenes [status]           is the channel's scenes project (Remotion) ready to render?
 * vp scenes setup [--3d]       make it ready: the project (templates/scenes) when there is none, the 3D packages with
 *                              --3d, npm install, Remotion's browser. Safe to run again; it only does what is missing.
 * The project is scenes/ in the channel, or channel.yaml explainer.scenes. See src/scaffold/scenes.ts.
 */
import {loadChannel} from './channel';
import {platformRoot} from '../src/scaffold/channel';
import {ensureScenes, scenesDir, scenesState} from '../src/scaffold/scenes';

const argv = process.argv.slice(2);
const sub = argv.find((a) => !a.startsWith('--')) ?? 'status';
const dir = scenesDir(process.cwd(), loadChannel());
const show = (s: ReturnType<typeof scenesState>) => {
  if (!s.project) { console.log(`no scenes project yet (${s.dir}): vp scenes setup makes one`); return; }
  console.log(`scenes project: ${s.dir}`);
  console.log(`  packages:  ${s.installed ? 'installed' : `missing ${s.missing.join(', ')}`}`);
  console.log(`  browser:   ${s.browser ? "Remotion's browser downloaded" : 'not downloaded'}`);
  console.log(`  3D:        ${s.threeD ? 'three.js + @remotion/three' : 'no (vp scenes setup --3d adds it)'}`);
};
if (sub === 'status') {
  const s = scenesState(dir);
  show(s);
  if (!s.installed || !s.browser) { console.log('\nnot ready: vp scenes setup'); process.exit(1); }
} else if (sub === 'setup') {
  show(ensureScenes(dir, {platform: platformRoot(), threeD: argv.includes('--3d')}));
  console.log('ok: ready to render scenes');
} else {
  console.error('usage: vp scenes [status] | vp scenes setup [--3d]');
  process.exit(2);
}
