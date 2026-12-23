/** Templates decide: what the header names is taken, a change for one video stays in that video, and the libraries have the last word. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CHOICE_KEYS, choiceProblems, choicesFrom, decides, readChoices, stylesFor, writeChoices} from '../src/templates/choices';
import {changeForVideo, listTemplates, readTemplate, saveTemplate, useTemplate} from '../src/templates/templates';
import {libraryVoices, platformLibrary} from '../src/library/library';
import {matters} from '../src/templates/choices';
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
  const {choices} = useTemplate(ws, 'case-file', v, {platform, lib, defaults: {style: 'comic', voice: {id: VOICE, name: 'George'}}, changes: choicesFrom({music: 'none', host: null})});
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

test('an older template, in prose only, still works as before', () => {
  const ws = tmp(), v = join(ws, 'v');
  saveTemplate(ws, 'old', '---\ntitle: Old\n---\n# Old\n');
  assert.deepEqual(useTemplate(ws, 'old', v, {platform, lib, defaults: {style: 'comic'}}).choices, {});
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
  assert.match(vp().out, /was not made from a template/);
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
  assert.match(vp('--set', 'style=nope').out, /no style "nope"/);
  assert.match(vp('--set', 'colour=red').out, /does not decide "colour"/);
});
