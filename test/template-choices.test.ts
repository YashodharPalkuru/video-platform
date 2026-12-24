/** Templates decide: what the header names is taken, a change for one video stays in that video, and the libraries have the last word. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CHOICE_KEYS, choiceProblems, choicesFrom, decides, readChoices, stylesFor, writeChoices} from '../src/templates/choices';
import {changeForVideo, listTemplates, readTemplate, choiceSources, saveTemplate, startFrom, switchTemplate, templateFromChoices, templateId, videoChoices} from '../src/templates/templates';
import {shelf as libraryShelf, storyClips} from '../src/library/shelf';
import {libraryVoices, platformLibrary} from '../src/library/library';
import {matters} from '../src/templates/choices';
import {channelChoices, layered, PLATFORM_DEFAULTS} from '../src/templates/defaults';
import {Fit, fitChanges, fitFromWords, fitPrompt, readFit, suggested} from '../src/templates/fit';
import {directorPrompt, templateDecisions} from '../src/studio/director';

const platform = join(import.meta.dirname, '..'), lib = platformLibrary(platform);
const tmp = () => mkdtempSync(join(tmpdir(), 'tpc-'));
const json = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
const VOICE = 'JBFqnCBsd6RMkjVDRZzb';
const text = `---\ntitle: Case: one\nformat: what-went-wrong\nstyle: dark-report\nguests: comic, map-story\nvoice: ${VOICE} George Senior\nmusic: calm: slow pads\n---\n# Case\n\nstyle: not a choice, this is prose\n`;

test('the header is read line by line, and written back without touching the rest', () => {
  const c = readChoices(text);
  assert.deepEqual(c, {format: 'what-went-wrong', style: 'dark-report', guests: ['comic', 'map-story'], voice: {id: VOICE, name: 'George Senior'}, music: 'calm: slow pads'});
  assert.deepEqual(readChoices(writeChoices(text, c)), c);
  const t = writeChoices(text, {style: 'comic', voice: undefined, guests: []});
  assert.match(t, /^title: Case: one$/m); assert.match(t, /style: not a choice/);
  assert.deepEqual(readChoices(t), {format: 'what-went-wrong', style: 'comic', guests: [], music: 'calm: slow pads'});
  assert.equal(decides(readChoices('---\ntitle: Old\n---\n# Old\nstyle: comic')), false);
  assert.deepEqual(readChoices(writeChoices('# No header', {style: 'comic'})), {style: 'comic'});
  assert.equal(writeChoices(text, {music: 'a\nstyle: x'}).match(/^style:/gm)!.length, 2, 'a value never adds a line of its own');
});

test('a name no library has is refused, and so is a shot-only style for a whole video', () => {
  assert.deepEqual(choiceProblems(readChoices(text), lib), []);
  assert.match(choiceProblems({style: 'nope'}, lib)[0], /no style "nope"/);
  assert.match(choiceProblems({style: 'neon-sign'}, lib)[0], /single shots/);
  assert.match(choiceProblems({voice: {id: 'George'}}, lib)[0], /voice's id first/);
});

test('every platform template names only what the libraries have, and decides format, style, guests, host, plan and music', () => {
  const all = listTemplates(tmp(), platform);
  assert.ok(all.length >= 3);
  for (const t of all) {
    assert.deepEqual(choiceProblems(t.choices, lib), [], t.id);
    for (const k of CHOICE_KEYS) assert.equal(k in t.choices, k !== 'voice', `${t.id}: ${k}`); // the voice is the channel's
  }
});

test('a video takes the template, the owner\'s changes and the channel\'s defaults, and says who decided', () => {
  const ws = tmp(), v = join(ws, 'v');
  const {choices} = startFrom(ws, v, {template: 'case-file', platform, lib, channel: {style: 'comic', voice: {id: VOICE, name: 'George'}}, changes: choicesFrom({music: 'none', host: null})});
  assert.equal(choices.style, 'dark-report'); assert.equal(choices.voice!.name, 'George'); assert.equal(choices.music, 'none'); assert.equal(choices.host, undefined);
  const p = json(join(v, 'picks.json'));
  assert.equal(p.style.by, 'template:case-file'); assert.equal(p.style.title, 'Radar Discovery');
  assert.equal(p.voice.by, 'channel'); assert.equal(p.voice.voice, VOICE);
  assert.equal(p.music.by, undefined); assert.equal(p.host, undefined);
  assert.match(readTemplate(ws, 'case-file', platform)!.text, /^music: low/m, 'the template itself is untouched');
  // later, by a tool: no longer the template's; by the owner's click: their own pick
  changeForVideo(v, {style: 'comic'}, lib);
  assert.equal(json(join(v, 'picks.json')).style, undefined);
  changeForVideo(v, {style: 'line-art'}, lib, true);
  assert.deepEqual([json(join(v, 'picks.json')).style.option, json(join(v, 'picks.json')).style.by], ['line-art', undefined]);
  assert.throws(() => changeForVideo(v, {style: 'nope'}, lib), /no style/);
  assert.equal(readChoices(readFileSync(join(v, 'template.md'), 'utf8')).style, 'line-art');
});

test('a video always starts with a full set: template, then channel, then platform', () => {
  const channel = channelChoices({style: {main: 'painted', guests: ['map-story']}, voice: {id: VOICE, name: 'George'}, defaults: {format: 'build-it-up'}});
  assert.deepEqual(layered({}).choices, PLATFORM_DEFAULTS); assert.deepEqual(choiceProblems(PLATFORM_DEFAULTS, lib), []);
  const a = layered({channel});
  assert.deepEqual([a.choices.format, a.choices.style, a.choices.guests, a.choices.host], ['build-it-up', 'painted', ['map-story'], 'voice-only']);
  assert.deepEqual([a.from.format, a.from.host, a.from.voice], ['channel', 'platform', 'channel']);
  const b = layered({channel, template: {style: 'dark-report'}, changes: {host: undefined, music: 'none'}});
  assert.deepEqual([b.choices.style, b.from.style, b.choices.guests, b.choices.format, b.choices.host, b.from.music], ['dark-report', 'template', [], 'build-it-up', undefined, 'you']);
  // a host of the channel's own brings its voice, unless the owner named one
  const hosts = [{id: 'asha', title: 'Asha', voice: 'VoiceOfAsha0001'}];
  assert.deepEqual(layered({channel: {...channel, host: 'asha'}, lib: {hosts}}).choices.voice, {id: 'VoiceOfAsha0001', name: 'Asha'});
  assert.equal(layered({channel, changes: {host: 'asha', voice: {id: VOICE}}, lib: {hosts}}).choices.voice!.id, VOICE);
});

test('a video without a template says who decided what, and can take one later', () => {
  const ws = tmp(), v = join(ws, 'v'), channel = {style: 'painted'};
  startFrom(ws, v, {platform, lib, channel, changes: {music: 'none'}});
  assert.equal(readFileSync(join(v, 'template.md'), 'utf8').replace(/^---[\s\S]*?\n---\n/, ''), '', 'a header alone');
  assert.equal(existsSync(join(v, 'video.json')), false);
  assert.deepEqual(choiceSources(v), {format: 'platform', style: 'channel', guests: 'platform', host: 'platform', music: 'you'});
  changeForVideo(v, {voice: {id: VOICE, name: 'George'}}, lib, true);
  const s = switchTemplate(ws, v, {template: 'falling-giant', platform, lib, channel});
  assert.equal(json(join(v, 'video.json')).template, 'falling-giant'); assert.match(readFileSync(join(v, 'template.md'), 'utf8'), /# Falling giant/);
  assert.deepEqual([s.choices.style, s.from.style, s.from.music, s.choices.voice!.name], ['chart-story', 'template', 'template', 'George']);
  const none = switchTemplate(ws, v, {platform, lib, channel});
  assert.equal(json(join(v, 'video.json')).template, undefined); assert.deepEqual([none.choices.style, none.choices.voice!.name], ['painted', 'George']);
});

test('a video from before every video had a header: read from its own files, and a change keeps them', () => {
  const v = join(tmp(), 'v'); mkdirSync(v, {recursive: true});
  for (const [f, x] of [['format', {id: 'explainer'}], ['style', {id: 'comic'}], ['music', {file: 'a.mp3'}], ['picks', {voice: {title: 'George', voice: VOICE}}]] as const) writeFileSync(join(v, `${f}.json`), JSON.stringify(x));
  assert.deepEqual(videoChoices(v, {guests: ['map-story']}), {format: 'explainer', style: 'comic', guests: ['map-story'], voice: {id: VOICE, name: 'George'}});
  assert.deepEqual(changeForVideo(v, {music: 'none'}, lib, true, {guests: ['map-story']}), {format: 'explainer', style: 'comic', guests: ['map-story'], voice: {id: VOICE, name: 'George'}, music: 'none'});
});

test('what fits a story: only names the libraries have, and only what would change', () => {
  const shelf = {...lib, templates: listTemplates(tmp(), platform)}, p = (id: string) => ({id, why: 'because'});
  assert.match(fitPrompt({topic: 'why GE fell', shelf}), /- falling-giant: Falling giant/);
  const f = readFit(`Sure:\n${JSON.stringify({template: p('falling-giant'), format: p('nope'), style: p('neon-sign'), host: p('voice-only'), guests: [p('comic'), p('made-up')]})}`, shelf)!;
  assert.deepEqual([f.template?.id, f.format, f.style, f.host?.id, f.guests.map((g) => g.id)], ['falling-giant', undefined, undefined, 'voice-only', ['comic']]);
  assert.equal(readFit('no idea', shelf), undefined);
  assert.deepEqual(fitChanges({style: p('comic'), host: p('voice-only'), guests: []}, {style: 'painted', host: 'voice-only'}).map((x) => x.key), ['style']);
  const w = fitFromWords([{id: 'chart-story', score: 3, why: 'the topic mentions "profit" → compare'}], [], shelf.templates);
  assert.deepEqual([w.template?.id, w.style?.why], ['falling-giant', 'The topic mentions "profit"']);
});

test('an older template, in prose only, still works as before', () => {
  const ws = tmp(), v = join(ws, 'v');
  saveTemplate(ws, 'old', '---\ntitle: Old\n---\n# Old\n');
  assert.deepEqual(startFrom(ws, v, {template: 'old', platform, lib, channel: {style: 'comic'}}).choices, {});
  assert.equal(existsSync(join(v, 'picks.json')), false);
  assert.deepEqual(stylesFor({main: 'comic', guests: ['map-story']}, '---\ntitle: Old\n---\n'), {main: 'comic', guests: ['map-story']});
  // a workspace's own template wins over the platform's with the same id
  saveTemplate(ws, 'case-file', '---\ntitle: Mine\n---\n# Mine\n');
  assert.equal(readTemplate(ws, 'case-file', platform)!.title, 'Mine');
  assert.equal(listTemplates(ws, platform).filter((t) => t.id === 'case-file').length, 1);
});

test('no guests named = every style, even when the channel lists some', () => {
  assert.deepEqual(stylesFor({main: 'comic', guests: ['map-story']}, '---\nstyle: painted\n---\n'), {main: 'painted', guests: []});
  assert.deepEqual(stylesFor({main: 'comic', guests: ['map-story']}, undefined), {main: 'comic', guests: ['map-story']});
});

test('the lead is told what not to ask, and that paid work still needs a click', () => {
  const decided = templateDecisions({...readChoices(text), guests: []}, lib);
  const p = directorPrompt({slug: 's', videosDir: 'videos', outDir: 'out', platform: '/p', vp: 'vp', text: 'hi', first: true, now: 'now', files: [], template: 'videos/s/template.md', decided});
  assert.match(p, /never offer a card or ask about them/); assert.match(p, /Style: Radar Discovery \(dark-report\)/);
  assert.match(p, /costs money[^\n]*offer one voice card with this voice/); assert.match(p, /topic, story, shots, review/);
  assert.doesNotMatch(p, /offer its choices first/i);
  const bare = directorPrompt({slug: 's', videosDir: 'videos', outDir: 'out', platform: '/p', vp: 'vp', text: 'hi', first: true, now: 'now', files: [], template: 'videos/s/template.md', bareTemplate: true, decided});
  assert.match(bare, /made with is in the header of videos\/s\/template\.md/); assert.doesNotMatch(bare, /follows the template/);
});

test('hosts: a plan counts only with someone on screen, and a person\'s recording needs no bought voice', () => {
  assert.ok(lib.hosts.some((h) => h.id === 'you') && lib.plans.length >= 4);
  assert.equal(matters({host: 'voice-only', plan: 'swap'}, 'plan'), false); assert.equal(matters({plan: 'swap'}, 'plan'), true);
  assert.match(choiceProblems({plan: 'nope'}, lib)[0], /no host plan "nope"/);
  assert.equal(templateDecisions({host: 'voice-only', plan: 'swap'}, lib).length, 1);
  const you = templateDecisions({host: 'you', plan: 'swap', voice: {id: VOICE}}, lib).join('\n');
  assert.match(you, /needs one recording of you/); assert.match(you, /Host plan: Swap/); assert.doesNotMatch(you, /costs money/);
  const ch = tmp(); mkdirSync(join(ch, 'hosts', 'asha'), {recursive: true});
  writeFileSync(join(ch, 'hosts', 'asha', 'host.json'), JSON.stringify({title: 'Asha', from: 'voice-only', voice: VOICE}));
  assert.equal(platformLibrary(platform, ch).hosts.find((h) => h.id === 'asha')!.voice, VOICE);
  writeFileSync(join(ch, 'hosts', 'asha', 'host.json'), '{');
  assert.equal(platformLibrary(platform, ch).hosts.length, lib.hosts.length);
});

test('voices: the narrator first, each voice once', () => {
  const v = libraryVoices(tmp(), {explainer: {voice: {id: 'g14YnDYCsy3k7XLlcKlO'}}});
  assert.equal(v[0].from, 'narrator'); assert.ok(v[0].about, 'what the catalogue knows about it is kept');
  assert.equal(new Set(v.map((x) => x.id)).size, v.length);
});

test('vp explainer template: sets up what is decided, and changes one thing for this video', () => {
  const root = join(tmp(), 'chan'); cpSync(join(platform, 'examples/minimal'), root, {recursive: true});
  const v = join(root, 'videos', 'spoon'); mkdirSync(v, {recursive: true});
  const vp = (...a: string[]) => { const r = spawnSync(process.execPath, [join(platform, 'cli/vp.mjs'), 'explainer', 'template', 'spoon', ...a], {cwd: root, encoding: 'utf8'}); return {code: r.status, out: r.stdout + r.stderr}; };
  assert.match(vp().out, /nothing is decided yet/);
  // painted: a style with no project to install
  writeFileSync(join(v, 'template.md'), '---\nformat: build-it-up\nstyle: painted\nmusic: none\n---\n# T\n');
  const a = vp('--apply'); assert.equal(a.code, 0, a.out);
  assert.deepEqual([json(join(v, 'format.json')).id, json(join(v, 'style.json')).id, json(join(v, 'music.json')).file], ['build-it-up', 'painted', null]);
  assert.equal(vp('--set', 'format=what-went-wrong', '--set', 'music=calm strings').code, 0);
  assert.deepEqual([json(join(v, 'format.json')).id, existsSync(join(v, 'music.json'))], ['what-went-wrong', false]);
  assert.deepEqual(JSON.parse(vp('--json').out).styles, {main: 'painted', guests: []}, 'the template\'s style, not the channel\'s');
  assert.equal(vp('--set', 'host=drawn-presenter', '--set', 'plan=bookends').code, 0);
  const h = json(join(v, 'host.json')); assert.deepEqual([h.name, h.plan, h.layout, h.first], ['drawn-presenter', 'bookends', 'hidden', 'full']);
  assert.equal(vp('--set', 'plan=swap').code, 0); assert.equal(json(join(v, 'host.json')).plan, 'swap');
  assert.equal(vp('--set', 'host=voice-only').code, 0); assert.equal(existsSync(join(v, 'host.json')), false);
  assert.equal(vp('--use', 'napkin-engineer').code, 0); assert.equal(json(join(v, 'video.json')).template, 'napkin-engineer'); assert.equal(json(join(v, 'format.json')).id, 'build-it-up');
  assert.match(vp('--set', 'style=nope').out, /no style "nope"/);
  assert.match(vp('--set', 'colour=red').out, /does not decide "colour"/);
});

test('what fits, more than one: the next best ones, known names only, never the first again; an open topic is marked', () => {
  const shelf = {...lib, templates: listTemplates(tmp(), platform)}, p = (id: string) => ({id, why: 'because'});
  const f = readFit(JSON.stringify({template: p('falling-giant'), style: p('comic'), more: {templates: [p('falling-giant'), p('case-file'), p('case-file'), p('nope')], styles: [p('neon-sign'), p('painted')], formats: 'x'}, open: true}), shelf)!;
  assert.deepEqual([suggested(f, 'template'), suggested(f, 'style'), suggested(f, 'format')].map((l) => l.map((x) => x.id)), [['falling-giant', 'case-file'], ['comic', 'painted'], []]);
  assert.equal(f.open, true);
  const old = Fit.parse({template: p('case-file'), at: 'x', by: 'y', from: 'topic'}); // a suggestion saved before there were more
  assert.deepEqual(suggested(old, 'template').map((x) => x.id), ['case-file']);
});

test('the library to watch: every template, format and style that can carry a video has clips that exist, told part by part', () => {
  const s = libraryShelf(tmp(), platform);
  assert.deepEqual(s.formats.map((x) => x.id).sort(), lib.formats.map((x) => x.id).sort());
  for (const x of [...s.templates, ...s.formats, ...s.styles]) {
    assert.ok(x.clips.length, `${x.id} has nothing to watch`);
    for (const c of x.clips) for (const f of [c.video, c.poster]) assert.ok(existsSync(join(platform, 'templates/styles', x.shownIn!, f)), `${x.id}: ${f}`);
  }
  const clips = storyClips([{name: 'A', intents: ['count']}, {name: 'B', intents: ['count']}, {name: 'C', intents: ['count']}], ['one', 'two'].map((n) => ({video: n, poster: n, intents: n === 'one' ? ['count'] : ['reveal']})));
  assert.deepEqual(clips.map((c) => [c.says, c.video]), [['A', 'one'], ['B', 'two'], ['C', 'one']]);
});

test('a set-up saved as a template: its choices in the header, the words of the one it came from, an id of its own', () => {
  const ws = tmp(), base = readTemplate(ws, 'case-file', platform)!;
  const text = templateFromChoices({title: 'Case\nfile', summary: 'x', choices: {...base.choices, style: 'comic'}, base: base.text});
  const id = templateId(ws, 'Case file', platform);
  assert.equal(id, 'case-file-2', 'the platform\'s own stays in the list');
  const t = saveTemplate(ws, id, text);
  assert.deepEqual([t.title, t.choices.style, t.choices.format], ['Case file', 'comic', 'what-went-wrong']);
  assert.match(text, /## What kind of video/); assert.equal(text.match(/^# /gm)!.length, 1);
  assert.deepEqual(readChoices(templateFromChoices({title: 'T', summary: 'x', choices: {style: 'comic'}})), {style: 'comic'});
});
