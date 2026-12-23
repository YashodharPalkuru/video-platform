/** Shorts: a Short asks and answers one question, plans whole words, and a draft voice never reaches YouTube. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {voiceGate} from '../src/explainer/gate';
import {bothSay, checkShort, strangerVerdict, whole} from '../src/explainer/short-check';
import {GAP, HOLD, Short, shortPlan, shortSeconds, shortText, ShortsFile} from '../src/explainer/shorts';
import type {Word} from '../src/explainer/timing';
import {parseDirector} from '../src/studio/director';

/** Half a second a word. */
const said = (t: string): Word[] => t.split(' ').map((w, i) => [w, i / 2, i / 2 + 0.4]);
const VIDEO = said('Why does ice float on water? Most things sink when they freeze. Cold water packs its molecules closer and closer. '
  + 'Then at four degrees it stops shrinking. Ice locks them into open rings with empty space inside. So ice floats because its rings hold more empty space.');
const shots = new Map([['cube', [0, 6]], ['rings', [6, 12]]] as const);
const problems = (raw: object, words = VIDEO) => {
  const short = Short.parse(raw);
  return checkShort({short, text: shortText(short, words), seconds: shortSeconds(short), words, shots: new Set(shots.keys()), others: [], story: {facts: undefined, banned: []} as never});
};
const at = (w: string, end = false) => { const i = VIDEO.findIndex((x) => x[0] === w); return end ? VIDEO[i][2] + 0.05 : VIDEO[i][1]; };
const JOINED = {id: 'j', title: 't', parts: [[0, at('freeze.', true)], [at('Ice'), at('inside.', true)], [at('So'), at('space.', true)]],
  question: 'Why does ice float on water?', answer: 'ice floats because its rings hold more empty space'};

test('a piece out of the middle is refused; the same video joined into question and answer passes', () => {
  const cut = problems({id: '1', title: 't', from: at('Then'), to: at('open'), question: 'why?', answer: 'rings'});
  assert.match(cut.fix.join('\n'), /leans on something said before/);
  assert.match(cut.fix.join('\n'), /stops in the middle of a sentence/);
  assert.match(cut.fix.join('\n'), /question is never said/);
  assert.deepEqual([problems(JOINED).block, problems(JOINED).fix], [[], []]);
});

test('question late, answer missing, a last line that asks, and lines that point elsewhere are each named', () => {
  const lines = (...say: string[]) => ({id: 'w', title: 't', script: say.map((s) => ({say: s, shot: 'cube'}))});
  const body = 'Water is strange, and most liquids are not like it at all when they get cold in winter.';
  assert.match(problems({...lines(body, body, 'Why does ice float?', 'Its rings are open.'), question: 'Why does ice float?', answer: 'Its rings are open.'}).fix.join('\n'), /comes too late/);
  assert.match(problems({...lines('Why does ice float?', body), question: 'Why does ice float?'}).fix.join('\n'), /no "answer"/);
  assert.match(problems({...lines('Why does ice float?', body, 'But why?'), question: 'Why does ice float?', answer: 'x'}).fix.join('\n'), /ends on a question/);
  assert.match(problems({...lines('Why does ice float?', body, 'See the full video.'), question: 'Why does ice float?', answer: 'x'}).fix.join('\n'), /points outside this Short/);
  assert.match(problems({id: 'w', title: 't', script: [{say: 'Hi.', shot: 'nope'}]}).block.join('\n'), /no shot "nope"/);
});

test('joined parts keep whole words, with a breath between them and a held last picture', () => {
  const s = Short.parse(JOINED), p = shortPlan(s, VIDEO, new Map(shots));
  assert.equal(p.words.map((w) => w[0]).join(' '), shortText(s, VIDEO));
  assert.equal(p.sound.length, 3);
  for (let i = 1; i < 3; i++) assert.ok(p.sound[i].at - (p.sound[i - 1].at + p.sound[i - 1].to - p.sound[i - 1].from) >= GAP - 0.01);
  assert.ok(p.seconds >= p.words.at(-1)![2] + HOLD - 0.2);
  for (let i = 1; i < p.stretches.length; i++) assert.equal(p.stretches[i].at, p.stretches[i - 1].end);
});

test('a written Short plays each line over its shot and never faster than twice', () => {
  const s = Short.parse({id: 'w', title: 't', script: [{say: 'Why?', shot: 'cube'}, {say: 'Open rings.', shot: 'rings', at: 1}]});
  assert.throws(() => shortPlan(s, VIDEO, new Map(shots)), /no voice yet/);
  const p = shortPlan(s, VIDEO, new Map(shots), {lines: [['0', 0, 1], ['1', 1.2, 3]], words: [['Why?', 0, 1], ['Open', 1.2, 2], ['rings.', 2, 3]]});
  assert.deepEqual(p.stretches.map((x) => [x.at, x.end, x.from]), [[0, 1.2, 0], [1.2, 3.8, 7]]);
  for (const x of p.stretches) assert.ok((x.to - x.from) / (x.end - x.at) <= 2.001);
  assert.equal(p.seconds, 3.8);
});

test('old cuts.json files still read, and a Short with nothing in it does not', () => {
  assert.equal(ShortsFile.parse({cuts: [{id: 1, title: 'old', from: 3, to: 20}]}).cuts[0].id, '1');
  assert.throws(() => Short.parse({id: '1', title: 'x'}));
});

test('the stranger: a fault counts only when both readings see it', () => {
  const v = (o: object) => strangerVerdict(JSON.stringify({question: 'q', answered: true, lost: [], ends: true, score: 8, fix: '', ...o}), 'the cards match')!;
  assert.ok(whole(bothSay(v({answered: false}), v({}))));
  assert.ok(!whole(bothSay(v({answered: false}), v({answered: false}))));
  assert.deepEqual(v({lost: ['the cards', 'not in it']}).lost, ['the cards']);
  assert.equal(strangerVerdict('no idea', 'x'), undefined);
});

test('a Short read by the draft voice is not uploadable, though the video is', () => {
  const d = mkdtempSync(join(tmpdir(), 'vp-short-'));
  mkdirSync(join(d, 'shorts', '1'), {recursive: true});
  writeFileSync(join(d, 'shorts', '1', 'voice.json'), '{"draft": true}');
  assert.ok(voiceGate(d, undefined, '1').some((x) => /Short 1 is read by the free/.test(x)));
  assert.deepEqual(voiceGate(d, undefined, '2'), []);
  assert.deepEqual(voiceGate(d), []);
});

test('the Shorts card: only the two known ways to make them are read', () => {
  const b = parseDirector('```pick\n' + JSON.stringify({step: 'shorts', title: 'Make them?', options: [{id: 'a', title: 'Yes', shorts: 'voice'}, {id: 'b', title: 'Test', shorts: 'draft'}, {id: 'c', title: 'No', shorts: 'free'}]}) + '\n```');
  const pick = b.blocks.find((x) => x.kind === 'pick') as {options: {shorts?: string}[]};
  assert.deepEqual(pick.options.map((o) => o.shorts), ['voice', 'draft', undefined]);
});

const VP = fileURLToPath(new URL('../cli/vp.mjs', import.meta.url)), repo = fileURLToPath(new URL('..', import.meta.url));
const python = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import PIL']).status === 0);
const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
test('vp explainer shorts joins parts into one tall film and refuses one with no answer', {skip: !(python && ffmpeg) && 'needs Pillow and ffmpeg'}, async () => {
  const {renderChannel, writeChannel} = await import('../src/scaffold/channel');
  const root = join(mkdtempSync(join(tmpdir(), 'vp-shorts-')), 'chan'), dir = join(root, 'videos', 'ice'), d = VIDEO.at(-1)![2] + 0.5;
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  mkdirSync(join(dir, 'voice'), {recursive: true}); mkdirSync(join(dir, 'shorts'));
  const text = VIDEO.map((w) => w[0]).join(' ');
  writeFileSync(join(dir, 'shots.json'), JSON.stringify({shots: [{id: 'a', line: text, image: 'grid'}]}));
  writeFileSync(join(dir, 'voice', 'shot-times.json'), JSON.stringify([['a', 0, d]]));
  const chars: string[] = [], starts: number[] = [], ends: number[] = [];
  for (const [w, a, b] of VIDEO) for (const [i, ch] of [...`${w} `].entries()) { chars.push(ch); starts.push(a + i * 0.01); ends.push(i < w.length - 1 ? a + i * 0.01 + 0.01 : b); }
  writeFileSync(join(dir, 'voice', 'alignment.json'), JSON.stringify({characters: chars, character_start_times_seconds: starts, character_end_times_seconds: ends}));
  assert.equal(spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `sine=f=440:d=${d}`, join(dir, 'voice', 'voice.mp3')]).status, 0);
  const run = (cuts: object[]) => { writeFileSync(join(dir, 'shorts', 'cuts.json'), JSON.stringify({cuts})); return spawnSync(process.execPath, [VP, '--channel', root, 'explainer', 'shorts', 'ice'], {encoding: 'utf8', env: {...process.env, VP_PYTHON: python}}); };
  const bad = run([{id: '1', title: 'x', from: at('Then'), to: at('open')}]);
  assert.notEqual(bad.status, 0); assert.match(bad.stdout + bad.stderr, /answer/);
  mkdirSync(join(root, 'out', 'ice', 'en'), {recursive: true});
  assert.equal(spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `testsrc=s=640x360:r=30:d=${d}`, '-pix_fmt', 'yuv420p', join(root, 'out', 'ice', 'en', 'ice-en.mp4')]).status, 0);
  const r = run([JOINED]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const got = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height:format=duration', '-of', 'csv=p=0', join(root, 'out', 'ice', 'shorts', 'ice-short-j.mp4')], {encoding: 'utf8'}).stdout;
  const [w, h, secs] = got.split(/[,\n]/).map(Number);
  assert.deepEqual([w, h], [1080, 1920]);
  assert.ok(secs > 15 && secs < 25, got);
});
