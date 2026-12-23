/** The first half minute as a small draft, before the rest of the pictures are made. */
import {existsSync, mkdirSync, readdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {notMadeYet} from '../../../src/explainer/check';
import {sceneKey} from '../../../src/explainer/freshness';
import {openingShots} from '../../../src/explainer/opening';
import {type Command, die, readJson} from '../command';
import {py} from '../engine';
import {beatCuts, sounds} from '../mix';
import {check} from '../shot-check';
import {idOf, type VideoContext} from '../video';
import {images} from './images';
import {scenes} from './scenes';

export const opening: Command = {
  name: 'opening',
  usage: [
    'vp explainer opening <slug>                  the first 30 s as a draft: paints and renders only its shots, so the look and pace are judged before the rest is made',
  ],
  run: async (c) => {
    const {f, shotList, needVoice} = c;
    const s = shotList(); needVoice();
    const o = openingShots(readJson(f.times)) ?? die('this video is a minute or less: build the draft instead (vp explainer build --draft)');
    const block = check(c, s).block.filter((x) => !notMadeYet(x));
    if (block.length) die(`fix the shot list first:\n${block.map((x) => `  ${x}`).join('\n')}`);
    const mine = s.shots.filter((x) => o.ids.includes(x.id));
    // The same commands that make everything, asked for these shots only: what they make is kept for the full build.
    const only = (ids: string[]): VideoContext => ({...c, arg: (k) => (k === 'only' ? ids.join(',') : undefined)});
    const painted = mine.filter((x) => !x.scene).map((x) => x.id);
    if (painted.length) await images.run(only(painted));
    const made = existsSync(f.scenesMade) ? readJson(f.scenesMade) as Record<string, string> : {};
    const drawn = (x: (typeof mine)[number]) => { const d = join(f.dir, 'scenes', x.scene!); return existsSync(d) && readdirSync(d).some((p) => p.endsWith('.png')) && (!made[x.scene!] || made[x.scene!] === sceneKey(x, idOf(f.style))); };
    const render = mine.filter((x) => x.scene && !drawn(x)).map((x) => x.id);
    if (render.length) await scenes.run(only(render));
    mkdirSync(dirname(f.opening), {recursive: true});
    const {music, whoosh} = sounds(c), cuts = beatCuts(c, s);
    py(['build', '--dir', f.dir, '--out', f.opening, '--draft', '--until', o.last, '--keep', f.drawn('draft'), ...(cuts ? ['--cuts', cuts] : []), ...(music ? ['--music', music] : []), ...(whoosh ? ['--whoosh', whoosh] : [])]);
    console.log(`the first ${mine.length} of ${s.shots.length} shots: ${f.opening}`);
  },
};
