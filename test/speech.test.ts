import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {checkShots} from '../src/explainer/check';
import {ShotList} from '../src/explainer/shots';
import {teluguSpelt, unreadable, voiceModelFor} from '../src/explainer/speech';
import {estimateTimes} from '../src/explainer/timing';
import {checkStory} from '../src/explainer/story-check';

const MIX = 'Speed అంటే, distance by time. Zero secondsలో, distance కూడా zero. School formula, ఇక్కడే ఆగిపోయింది.';
const SPELT = 'స్పీడ్ అంటే, డిస్టెన్స్ బై టైమ్. జీరో సెకండ్స్లో, డిస్టెన్స్ కూడా జీరో.';

test('the voice model reads the script: Telugu gets one that knows it, on any channel', () => {
  assert.deepEqual(voiceModelFor(MIX), {model: 'eleven_v4', lang: 'te'});
  assert.deepEqual(voiceModelFor('A bike shows its speed right now.'), {model: 'eleven_multilingual_v2', lang: undefined});
  assert.equal(voiceModelFor('Speed అంటే, distance by time. కానీ ఏ speed?').model, 'eleven_v4', 'a short sample, mostly English words');
  assert.equal(voiceModelFor('In Telugu a piece is called ముక్క, and that is all you need to know today.').lang, undefined, 'one quoted word');
  assert.deepEqual(voiceModelFor(MIX, {model: 'eleven_v3'}), {model: 'eleven_v3', lang: 'te'}, 'what the video asks for wins');
});

test('a model that cannot read Telugu is refused before it is paid', () => {
  assert.match(unreadable(MIX, 'eleven_multilingual_v2')!, /cannot read Telugu/);
  assert.equal(unreadable(MIX, 'eleven_v4'), undefined);
  assert.equal(unreadable('Plain English words.', 'eleven_multilingual_v2'), undefined);
});

test('technical words in Telugu letters are named, with their endings; everyday Telugu is left alone', () => {
  assert.deepEqual(teluguSpelt(MIX), []);
  assert.deepEqual(teluguSpelt(SPELT).map((x) => x.english), ['speed', 'distance', 'time', 'zero', 'seconds']);
  assert.match(checkStory({text: SPELT, banned: [], examples: []}).fix.join(), /స్పీడ్ as "speed"/);
  assert.deepEqual(checkStory({text: MIX, banned: [], examples: []}).fix, []);
  const list = ShotList.parse({size: [1080, 1920], shots: [{id: 'a', line: SPELT, image: 'a.png'}, {id: 'b', line: MIX, image: 'b.png'}]});
  const fix = checkShots({list, exists: () => true, times: new Map(), cards: () => [], styles: () => new Map(), kitMissing: () => false, endCard: 0}).fix;
  assert.equal(fix.length, 1); assert.match(fix[0], /^shot a: write/);
});

test('a Telugu script is timed at its own pace', () => {
  const words = Array(18).fill('మాట').join(' ');
  assert.equal(estimateTimes([{id: 'a', line: words}])[0][2], 10);
  assert.equal(estimateTimes([{id: 'a', line: Array(26).fill('word').join(' ')}])[0][2], 10);
});

test('the skill\'s own Telugu examples follow its rule', () => {
  const md = readFileSync('skills/video-explainer/SKILL.md', 'utf8').split('## Telugu')[1].split('\n## ')[0];
  const right = md.split('\n').filter((l) => l.startsWith('   | ') && !l.includes('---')).map((l) => l.split('|')[2]).join(' ');
  assert.ok(/[\u0C00-\u0C7F]/.test(right)); assert.deepEqual(teluguSpelt(right), []);
});
