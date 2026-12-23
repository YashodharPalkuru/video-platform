import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {benchArgs, benchRoutes, isNight} from '../cli/studio-bench';
import {renderChannel, writeChannel} from '../src/scaffold/channel';
import {loadChannelAt} from '../src/studio/channels';
import {readModels, writeModels} from '../src/studio/profile';

const repo = fileURLToPath(new URL('..', import.meta.url));

test('the quality check runs on the channel\'s lead', () => {
  assert.deepEqual(benchArgs('opus'), ['--engine', 'claude', '--model', 'opus']);
  assert.deepEqual(benchArgs('agy'), ['--engine', 'agy']);
  assert.deepEqual(benchArgs('codex:gpt-6.2-sol'), ['--engine', 'codex', '--model', 'gpt-6.2-sol']);
  assert.deepEqual([new Date(2026, 11, 23, 0, 59), new Date(2026, 11, 23, 1), new Date(2026, 11, 23, 5)].map(isNight), [false, true, false]);
});

test('the quality check: due on a new channel, started by a click, and by itself only at night when the channel asks for it', async () => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-bench-')), 'chan');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  class HttpError extends Error { constructor(public code: number, m: string) { super(m); } }
  let sent: any; const jobs: string[][] = [];
  const b = benchRoutes({HttpError, send: (_r, _c, x) => { sent = x; }, readBody: async () => ({}), vp: join(repo, 'cli', 'vp.mjs'), channelJobs: '_channel', startJob: (o) => { jobs.push(o.args); return {id: 'j'} as never; }});
  const ctx = () => ({channel: 'k', root, ch: loadChannelAt(root)});
  await b.handle({method: 'GET'} as never, {} as never, ['api', 'channels', 'k', 'bench'], ctx());
  assert.deepEqual(sent.suites.map((s: {suite: string; due: string[]}) => [s.suite, s.due]), [['shots', ['never run']], ['story', ['never run']]]);
  await b.handle({method: 'POST'} as never, {} as never, ['api', 'channels', 'k', 'bench'], ctx());
  const want = ['harness', 'bench', 'due', ...benchArgs(ctx().ch.explainer.chat)];
  assert.deepEqual(jobs, [want]);
  const night = new Date(2026, 11, 23, 2);
  assert.equal(await b.night(ctx(), night), undefined, 'not asked for');
  writeModels(root, {...readModels(root), harness: {store: 'local', checks: 'night'}});
  assert.equal(await b.night(ctx(), new Date(2026, 11, 23, 12)), undefined, 'daytime');
  await b.night(ctx(), night);
  assert.deepEqual(jobs, [want, want]);
  await assert.rejects(b.handle({method: 'POST'} as never, {} as never, ['api', 'channels', 'k', 'bench', 'story', 'accept'], ctx()), /no newer drop/);
});
