/** What a video is made with (its template's, the channel's and the platform's choices), and changes for this video only. */
import {existsSync, readFileSync, rmSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {platformLibrary} from '../../../src/library/library';
import {platformRoot} from '../../../src/scaffold/channel';
import {CHOICE_KEYS, choicesFrom, choiceTitles, matters, NO_MUSIC, stylesFor, VOICE_ONLY, type Choices} from '../../../src/templates/choices';
import {channelChoices} from '../../../src/templates/defaults';
import {changeForVideo, switchTemplate, TEMPLATE_FILE, videoChoices} from '../../../src/templates/templates';
import {type Command, die, readJson} from '../command';
import type {VideoContext} from '../video';
import {idOf} from '../video';
import {host} from './host';
import {music} from './music';
import {format, style} from './style';

/** Another command, run with these options only: the pieces are set up by the commands that own them. */
const as = (c: VideoContext, sub: string, o: {use?: string; plan?: string; flags?: string[]}): VideoContext =>
  ({...c, sub, arg: (k) => (k === 'use' || k === 'plan' ? o[k] : undefined), many: () => [], flag: (k) => !!o.flags?.includes(k)});

/** The host the video has now; no host.json = voice only. */
const hostNow = (c: VideoContext): {name?: string; plan?: string} => (existsSync(c.f.host) ? readJson(c.f.host) : {name: VOICE_ONLY});

/** The choices that put a file in the video. The format goes before the style: a style picked without one brings
 *  the explainer. The style is last: a first drawing kit downloads for minutes and can fail, and the rest is in by then. */
const SET_UP: {key: keyof Choices; due: (c: VideoContext, x: Choices) => boolean; run: (c: VideoContext, x: Choices) => void | Promise<void>}[] = [
  {key: 'format', due: (c, x) => !!x.format && idOf(c.f.format) !== x.format, run: (c, x) => format.run(as(c, 'format', {use: x.format}))},
  {key: 'music', due: (c, x) => x.music === NO_MUSIC && (!existsSync(c.f.music) || !!readJson(c.f.music).file), run: (c) => music.run(as(c, 'music', {flags: ['none']}))},
  {key: 'host', due: (c, x) => !!x.host && hostNow(c).name !== x.host, run: (c, x) => host.run(as(c, 'host', {use: x.host}))},
  // A plan seats a host, so it waits until the video has one.
  {key: 'plan', due: (c, x) => !!x.plan && matters(x, 'plan') && existsSync(c.f.host) && hostNow(c).plan !== x.plan, run: (c, x) => host.run(as(c, 'host', {plan: x.plan}))},
  // Music again after "no music": the Soundtrack step opens, and the lead chooses a track.
  {key: 'music', due: (c, x) => x.music !== NO_MUSIC && existsSync(c.f.music) && !readJson(c.f.music).file, run: (c) => rmSync(c.f.music)},
  {key: 'style', due: (c, x) => !!x.style && idOf(c.f.style) !== x.style, run: (c, x) => style.run(as(c, 'style', {use: x.style}))},
];

export const template: Command = {
  name: 'template',
  valued: ['set', 'use'],
  usage: [
    'vp explainer template <slug> [--json]       what this video is made with (nobody is asked about these)',
    'vp explainer template <slug> --use <id>     follow this template from here on ("none": the channel\'s and the platform\'s defaults)',
    'vp explainer template <slug> --apply        set those up: format, style, host and its plan, no music',
    `vp explainer template <slug> --set <what>=<value>   change it for this video only (${CHOICE_KEYS.join(', ')}; empty = ask the owner)`,
  ],
  run: async (c) => {
    const file = join(c.f.dir, TEMPLATE_FILE), root = process.cwd(), lib = platformLibrary(platformRoot(), root), channel = channelChoices(c.ch.explainer);
    const sets = c.many('set').map((x) => { const i = x.indexOf('='); return i < 1 ? die(`--set <what>=<value>, for example --set style=comic (got "${x}")`) : [x.slice(0, i), x.slice(i + 1)] as const; });
    const wrong = sets.find(([k]) => !(CHOICE_KEYS as string[]).includes(k));
    if (wrong) die(`a template does not decide "${wrong[0]}" (${CHOICE_KEYS.join(', ')})`);
    const use = c.arg('use'), changes = choicesFrom(Object.fromEntries(sets));
    let choices = videoChoices(c.f.dir, channel);
    try {
      if (use) choices = switchTemplate(dirname(root), c.f.dir, {...(use === 'none' ? {} : {template: use}), platform: platformRoot(), lib, channel, changes}).choices;
      else if (sets.length) choices = changeForVideo(c.f.dir, changes, lib, false, channel);
    } catch (e) { die((e as Error).message); }
    if (use || sets.length || c.flag('apply')) for (const s of SET_UP) if (s.due(c, choices)) await s.run(c, choices);
    if (c.flag('json')) return void console.log(JSON.stringify({choices, styles: stylesFor(c.ch.explainer.style, existsSync(file) ? readFileSync(file, 'utf8') : undefined)}));
    const rows = choiceTitles(choices, lib);
    console.log(rows.length ? rows.map((r) => `${r.name.padEnd(13)} ${r.title}`).join('\n') : 'nothing is decided yet: the lead asks (vp explainer template <slug> --set style=<id>)');
  },
};
