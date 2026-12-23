/** The video and what is drawn from it: stills, the contact sheet, the end card, the vertical cuts. */
import {existsSync, mkdirSync, renameSync, rmSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {masterInPlace} from '../../../src/explainer/master';
import {appendCostEntry} from '../../../src/ledger/store';
import {platformRoot} from '../../../src/scaffold/channel';
import {type Command, die, readJson} from '../command';
import {py} from '../engine';
import {beatCuts, sounds} from '../mix';
import {check, sayAdvice} from '../shot-check';

export const previews: Command = {
  name: 'previews',
  valued: ['only'],
  usage: [
    'vp explainer previews <slug> [--only ids]   one still per shot with every layer in place (the studio\'s image board)',
  ],
  run: (c) => {
    const {arg, f, shotList, needVoice} = c;
    shotList(); needVoice();
    mkdirSync(f.previews, {recursive: true});
    py(['previews', '--dir', f.dir, '--out-dir', f.previews, '--draft', ...(arg('only') ? ['--only', arg('only')!] : [])]);
  },
};

export const sheet: Command = {
  name: 'sheet',
  usage: [
    'vp explainer sheet <slug>                    16-frame contact sheet, for Claude to check before the owner sees it',
  ],
  run: (c) => {
    const {f, shotList, needVoice} = c;
    shotList(); needVoice();
    mkdirSync(dirname(f.sheet), {recursive: true});
    py(['sheet', '--dir', f.dir, '--out', f.sheet]);
  },
};

export const build: Command = {
  name: 'build',
  usage: [
    'vp explainer build <slug> [--draft] [--no-end-card] [--fresh]   the video: out/<slug>/<lang>/<slug>-<lang>.mp4 + .srt, with',
    '                                             the end card for YouTube\'s end screen (channel.yaml explainer.endCard, 12 s; 5 s on a video under a minute).',
    '                                             Only shots that changed since the last build are drawn; --fresh draws them all',
  ],
  run: (c) => {
    const {flag, slug, lang, f, ledger, shotList, needVoice, renderCheck, endCard} = c;
    const s = shotList(); needVoice();
    const r = check(c, s);
    if (r.block.length) die(`fix the shot list first:\n${r.block.map((x) => `  ${x}`).join('\n')}`);
    for (const x of r.fix) console.log(`  worth fixing: ${x}`);
    sayAdvice(r.advice);
    const out = flag('draft') ? f.draft : f.video;
    mkdirSync(dirname(out), {recursive: true});
    const {music, whoosh} = sounds(c);
    const cuts = beatCuts(c, s);
    const keep = f.drawn(flag('draft') ? 'draft' : 'final');
    if (flag('fresh')) rmSync(keep, {recursive: true, force: true});
    const t0 = Date.now();
    py(['build', '--dir', f.dir, '--out', out, '--keep', keep, ...(cuts ? ['--cuts', cuts] : []), '--end-card', String(flag('no-end-card') ? 0 : endCard()), ...(flag('draft') ? ['--draft'] : ['--srt', f.captions]), ...(music ? ['--music', music] : []), ...(whoosh ? ['--whoosh', whoosh] : [])]);
    if (!flag('draft')) console.log(masterInPlace(out, join(platformRoot(), 'cli', 'vp.mjs')));
    appendCostEntry(ledger, {at: new Date().toISOString(), provider: 'render', kind: 'render', slug, lang, scene: flag('draft') ? 'draft' : 'final', seconds: Math.round((Date.now() - t0) / 1000)});
    if (!flag('draft')) py(['sheet', '--dir', f.dir, '--out', f.sheet, '--end-card', String(flag('no-end-card') ? 0 : endCard())]);
    if (!flag('draft')) renderCheck();
  },
};

export const endCardOnly: Command = {
  name: 'end-card',
  usage: [
    'vp explainer end-card <slug>                 add the end card to a video built without one (its shots are not drawn again)',
  ],
  run: (c) => {
    const {f, shotList, needVoice, renderCheck, endCard} = c;
    shotList(); needVoice();
    if (!existsSync(f.video)) die(`build the video first (${f.video})`);
    if (!endCard()) die('this channel has no end card (channel.yaml explainer.endCard: 0)');
    const {music, whoosh} = sounds(c);
    const tmp = `${f.video}.with-card.mp4`;
    py(['endcard', '--dir', f.dir, '--in', f.video, '--out', tmp, '--end-card', String(endCard()), ...(music ? ['--music', music] : []), ...(whoosh ? ['--whoosh', whoosh] : [])]);
    renameSync(tmp, f.video);
    console.log(masterInPlace(f.video, join(platformRoot(), 'cli', 'vp.mjs')));
    py(['sheet', '--dir', f.dir, '--out', f.sheet, '--end-card', String(endCard())]);
    renderCheck();
  },
};

export const shorts: Command = {
  name: 'shorts',
  valued: ['only'],
  usage: [
    'vp explainer shorts <slug> [--only <id>]     vertical cuts from shorts/cuts.json: out/<slug>/shorts/',
  ],
  run: (c) => {
    const {arg, f} = c;
    if (!existsSync(f.cuts)) die(`${f.cuts} does not exist yet: Claude picks the cuts (id, from, to, hook, focus)`);
    if (!existsSync(f.video)) die(`build the video first (${f.video})`);
    const cuts: {id: string}[] = readJson(f.cuts).cuts;
    if (arg('only') && !cuts.some((c) => String(c.id) === arg('only'))) die(`no cut ${arg('only')} in ${f.cuts} (cuts: ${cuts.map((c) => c.id).join(', ') || 'none'})`);
    for (const c of cuts) {
      if (arg('only') && String(c.id) !== arg('only')) continue;
      const out = f.short(String(c.id));
      mkdirSync(dirname(out), {recursive: true});
      py(['short', '--dir', f.dir, '--cut', String(c.id), '--long', f.video, '--out', out]);
    }
  },
};
