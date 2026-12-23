/** Who talks: a person's own recording as the narration, and where they sit in each shot. */
import {rmSync} from 'node:fs';
import {CORNERS, hostProblems, LAYOUTS, layoutOf, type Layout} from '../../../src/explainer/host';
import {readHost, useTake, writeHost} from '../../../src/explainer/host-take';
import {type Command, die} from '../command';

export const host: Command = {
  name: 'host',
  valued: ['take', 'layout', 'corner', 'only'],
  usage: [
    'vp explainer host <slug> [--take <recording>] who talks and where they sit (docs/explainer.md, The host): a person\'s recording',
    '    becomes the narration and is laid over the shots. [--layout corner|side|full|hidden [--only <id,id>]] [--corner bottom-left] [--off]',
  ],
  run: (c) => {
    const {arg, flag, slug, lang, f, shotList} = c;
    try {
      const only = arg('only')?.split(',').filter(Boolean);
      if (arg('take')) {
        const r = useTake(f, shotList(), arg('take')!, lang);
        console.log(`ok the recording is the narration: ${r.shots} shots, ${r.seconds.toFixed(1)} s`);
        for (const n of r.notes) console.log(`note: ${n}`);
        for (const m of r.missing) console.log(`  shot ${m.id}: only ${Math.round(m.share * 100)}% of its words were heard: "${m.line.slice(0, 60)}"`);
        for (const x of r.extra) console.log(`  ${x.from.toFixed(1)}-${x.to.toFixed(1)} s was said but is not in the script: "${x.text.slice(0, 80)}"`);
      }
      const h = readHost(f);
      if (flag('off')) {
        if (!h) die('this video has no host');
        rmSync(f.host);
        console.log(`${slug}: voice only again. The recording is still in ${f.dir}/host/ and is still the narration until another voice is made`);
        return;
      }
      if (!h) die(`${slug} is voice only. A host needs a recording: vp explainer host ${slug} --take <file>`);
      const layout = arg('layout'), corner = arg('corner');
      if (layout && !(layout in LAYOUTS)) die(`no layout ${layout} (${Object.keys(LAYOUTS).join(', ')})`);
      if (corner && !(CORNERS as readonly string[]).includes(corner)) die(`no corner ${corner} (${CORNERS.join(', ')})`);
      const s = shotList();
      if (only) { const bad = only.filter((id) => !s.shots.some((x) => x.id === id)); if (bad.length) die(`no shot ${bad.join(', ')}`); if (!layout) die('--only goes with --layout'); }
      if (layout && only) for (const id of only) h!.shots[id] = layout as Layout;
      else if (layout) h!.layout = layout as Layout;
      if (corner) h!.corner = corner as typeof CORNERS[number];
      if (layout || corner) writeHost(f, h!);
      console.log(s.shots.map((x) => `  ${x.id.padEnd(8)} ${layoutOf(h!, x.id)}`).join('\n'));
      for (const x of hostProblems(h!, s)) console.log(`  ${x}`);
    } catch (e) { die((e as Error).message); }
  },
};
