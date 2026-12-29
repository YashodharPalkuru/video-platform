import {test} from 'node:test';
import assert from 'node:assert/strict';
import {draftSpeaker, speak} from '../cli/voice/draft';

const job = {voice: 'en-us', rate: '160', text: '/tmp/a.txt', out: '/tmp/a.wav'};

test('the free draft voice: say on a Mac, espeak-ng on Linux, none on Windows', () => {
  assert.equal(draftSpeaker('darwin')?.bin, 'say');
  const linux = draftSpeaker('linux')!;
  assert.equal(linux.bin, 'espeak-ng');
  assert.deepEqual(linux.args(job), ['-v', 'en-us', '-s', '160', '-w', '/tmp/a.wav', '-f', '/tmp/a.txt']);
  assert.deepEqual([linux.voice('en'), linux.voice('te'), linux.voice('pt-BR')], ['en-us', 'te', 'pt-br']);
  assert.equal(draftSpeaker('win32'), undefined);
});

test('a computer that cannot speak says what to install', () => {
  assert.throws(() => speak(job, undefined), /needs a Mac or Linux/);
  assert.throws(() => speak(job, {...draftSpeaker('linux')!, bin: 'no-such-speaker'}), /needs no-such-speaker: sudo apt install espeak-ng/);
});
