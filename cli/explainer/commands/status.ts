/** Where a video stands. */
import {existsSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import type {RailFile} from '../../../src/explainer/freshness';
import {stepViews} from '../../../src/explainer/progress';
import {type Command, die} from '../command';

export const status: Command = {
  name: 'status',
  usage: [
    'vp explainer status <slug> [--json]          which steps are done (the studio\'s left rail)',
  ],
  run: (c) => {
    const {flag, ch, slug, f} = c;
    if (!existsSync(f.dir)) die(`no video ${slug} (${f.dir} does not exist)`);
    const read = (k: RailFile) => { const p = f[k]; return existsSync(p) ? readFileSync(p, 'utf8') : undefined; };
    const hasScenes = (() => { try { return /"remotion"\s*:/.test(readFileSync(join((ch as {explainer?: {scenes?: string}}).explainer?.scenes ?? 'scenes', 'package.json'), 'utf8')); } catch { return false; } })();
    const steps = stepViews(f, existsSync, read, (p) => (existsSync(p) ? statSync(p).mtimeMs : 0), {scenes: hasScenes});
    if (flag('json')) console.log(JSON.stringify(steps, null, 1));
    else for (const s of steps) console.log(`${s.state === 'done' ? '✓' : s.state === 'now' ? '→' : ' '} ${s.name.padEnd(8)} ${s.kind === 'you' ? 'you pick' : 'auto    '} ${s.detail ?? ''}${s.check ? `  look at this: ${s.check}` : ''}`);
  },
};
