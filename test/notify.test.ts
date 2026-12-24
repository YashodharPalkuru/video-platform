import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {needOf} from '../src/studio/needs';
import {isSubscription, Notifier, type Push, type Waiting} from '../src/studio/notify';
import type {ChatMessage} from '../src/studio/api-types';

const m = (o: Partial<ChatMessage>): ChatMessage => ({id: 'c1', role: 'claude', at: '2026-12-24T00:00:00Z', text: 'Hi', status: 'done', ...o});
const you = m({id: 'y1', role: 'you', status: undefined}), note = m({id: 's1', role: 'studio', status: undefined, text: 'Running the jobs the lead queued.'});
const pick = (picked?: string) => m({blocks: [{kind: 'pick', question: 'Which **hook**?', options: [], picked}]});

test('what a chat waits for', () => {
  assert.equal(needOf([]), undefined);
  assert.equal(needOf([m({}), you]), undefined, 'the owner spoke last');
  assert.deepEqual(needOf([you, pick()]), {id: 'c1', kind: 'pick', text: 'Your pick: Which hook?'});
  assert.equal(needOf([pick(), note])?.kind, 'pick', 'a note about a job does not answer the question');
  assert.equal(needOf([pick('a')])?.kind, 'answer');
  assert.equal(needOf([m({blocks: [{kind: 'run', tool: 'build', job: 'j'}]})]), undefined, 'the studio works on');
  assert.equal(needOf([m({blocks: [{kind: 'run', tool: 'build', error: 'no'}]})])?.kind, 'answer');
  const card = {kind: 'publish' as const, title: 't', description: '', tags: [], thumbnails: []};
  assert.equal(needOf([m({blocks: [card]})])?.kind, 'publish');
  assert.equal(needOf([m({status: 'failed', text: 'Stopped.'})]), undefined, 'the owner stopped it');
  assert.deepEqual(needOf([m({status: 'failed', text: 'exit 1'})]), {id: 'c1', kind: 'stopped', text: 'Stopped: exit 1'});
  assert.equal(needOf([m({status: 'thinking'})])?.kind, 'stopped', 'a restart cut it off');
  const limit = {agent: 'claude', others: []};
  assert.equal(needOf([you, m({role: 'studio', limit})])?.kind, 'stopped');
  assert.equal(needOf([you, m({role: 'studio', limit: {...limit, taken: 'agy'}})]), undefined);
});

const sub = (n: number) => ({endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys: {p256dh: 'p', auth: 'a'}});
const setup = () => {
  const file = join(mkdtempSync(join(tmpdir(), 'vp-notify-')), '.vp-studio', 'notify.json'), sent: {to: string; push: Push}[] = [];
  const o = {now: 0, fail: undefined as undefined | {statusCode?: number}};
  const make = () => new Notifier({file, now: () => o.now, makeKeys: async () => ({publicKey: 'pub', privateKey: 'secret'}), send: async (s, push) => { if (o.fail) throw Object.assign(new Error('no'), o.fail); sent.push({to: s.endpoint, push}); }});
  return {file, sent, o, make};
};
const w = (id: string, slug = 'dam'): Waiting => ({channel: 'chan', slug, title: 'The dam', need: {id, kind: 'pick', text: 'Your pick'}});

test('a video that newly waits is told once, on every device, also after a restart', async () => {
  const {sent, make, file} = setup(), n = make();
  n.add(sub(1), 'Phone'); n.add(sub(2), 'Mac'); n.add(sub(1), 'Phone');
  await n.tick([w('old')]); await n.tick([w('old')]);
  assert.equal(sent.length, 0, 'what waited before the first look is not news');
  await n.tick([w('new')]);
  assert.equal(sent.length, 0, 'the lead may go on by itself');
  await n.tick([w('new')]); await n.tick([w('new')]);
  assert.deepEqual(sent.map((x) => x.to).sort(), [sub(1).endpoint, sub(2).endpoint]);
  assert.deepEqual(sent[0].push, {title: 'The dam', body: 'Your pick', tag: 'chan/dam', url: '#/chan/dam'});
  assert.ok(n.unread('chan', 'dam', w('new').need));
  const again = make();
  await again.tick([w('new')]); await again.tick([w('new')]);
  assert.equal(sent.length, 2);
  again.look('chan', 'dam');
  assert.equal(again.unread('chan', 'dam', w('new').need), false);
  assert.equal(JSON.stringify(await again.view()).includes('secret'), false);
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o77, 0, 'the key is the owner\'s only');
  assert.ok(readFileSync(file, 'utf8').includes('secret'));
});

test('no push for the video on screen; one again once the owner has left it', async () => {
  const {sent, make, o} = setup(), n = make();
  n.add(sub(1), 'Phone'); await n.tick([]);
  n.look('chan', 'dam');
  await n.tick([w('a')]); await n.tick([w('a')]);
  assert.equal(sent.length, 0);
  o.now = 60_000;
  await n.tick([w('b')]); await n.tick([w('b')]);
  assert.equal(sent.length, 1);
});

test('no network: tried again while it still waits; a browser that is gone is forgotten', async () => {
  const {sent, make, o} = setup(), n = make();
  n.add(sub(1), 'Phone'); await n.tick([]);
  o.fail = {}; await n.tick([w('a')]); await n.tick([w('a')]);
  o.fail = undefined; await n.tick([w('a')]);
  assert.equal(sent.length, 1);
  o.fail = {}; await n.tick([w('b')]); await n.tick([w('b')]);
  o.fail = undefined; await n.tick([]);
  assert.equal(sent.length, 1, 'answered meanwhile');
  o.fail = {statusCode: 410}; await n.tick([w('c')]); await n.tick([w('c')]);
  assert.equal((await n.view()).devices.length, 0);
});

test('only the browsers\' own push services are accepted', () => {
  assert.ok(isSubscription(sub(1)));
  for (const endpoint of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.org/x', 'https://127.0.0.1/x', 'https://evilpush.apple.com/x', 'x']) assert.equal(isSubscription({...sub(1), endpoint}), false, endpoint);
  assert.ok(isSubscription({...sub(1), endpoint: 'https://web.push.apple.com/x'}));
  assert.equal(isSubscription({endpoint: sub(1).endpoint}), false);
});
