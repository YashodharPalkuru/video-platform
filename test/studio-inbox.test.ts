import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdirSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inboxRoutes} from '../cli/studio-inbox';
import {inboxView, slugOf} from '../src/studio/inbox';
import {renderChannel, writeChannel} from '../src/scaffold/channel';
import {loadChannelAt} from '../src/studio/channels';

const repo = fileURLToPath(new URL('..', import.meta.url));
const VP = join(repo, 'cli', 'vp.mjs');
const at = '2026-12-23T01:00:00.000Z';

/** What a video's lead does through the harness tools (MCP over stdin), as its engine would. */
const askAsLead = (root: string, slug: string, calls: [string, object][]) => new Promise<void>((ok, no) => {
  const kid = spawn(process.execPath, [VP, 'harness', 'serve', '--run', `lead-${slug}`], {cwd: root, stdio: ['pipe', 'pipe', 'inherit']});
  const say = (m: object) => kid.stdin.write(`${JSON.stringify({jsonrpc: '2.0', ...m})}\n`);
  let out = '';
  kid.stdout.on('data', (b) => { out += b; if (out.split('\n').length > calls.length + 1) kid.stdin.end(); });
  kid.on('close', () => ((out.match(/waits for the owner|Filed for the owner/g) ?? []).length === calls.length ? ok() : no(new Error(out))));
  say({method: 'initialize', id: 0, params: {protocolVersion: '2025-06-18', capabilities: {}, clientInfo: {name: 'test', version: '1'}}});
  say({method: 'notifications/initialized'});
  calls.forEach(([name, a], k) => say({method: 'tools/call', id: k + 1, params: {name, arguments: a}}));
});

test('the inbox: what waits in plain fields, a failure says why, and only lessons in use are listed', () => {
  const v = inboxView({
    approvals: [
      {id: 'a1', kind: 'vp', status: 'pending', at, reason: 'the voice is picked', risk: 'paid', argv: ['explainer', 'voice', 'tea'], run: 'lead-tea', quote: '900 credits'},
      {id: 'a2', kind: 'lesson', status: 'pending', at, reason: 'New lesson: x', risk: 'memory', lessonId: 'l1', run: '20261223-ab'},
      {id: 'a3', kind: 'vp', status: 'failed', at, reason: 'music', risk: 'paid', argv: ['explainer', 'music', 'tea'], result: {code: 1, tail: 'one\nover the limit\n'}},
      {id: 'a4', kind: 'vp', status: 'done', at, reason: 'old', risk: 'paid', argv: ['x']},
    ],
    lessons: [
      {id: 'l1', text: 'Say numbers in lakh', status: 'proposed', at, source: 'tea', why: 'you asked twice', level: 'platform'},
      {id: 'l2', text: 'No jokes in the hook', status: 'active', at, source: 'tea'},
      {id: 'l3', text: 'Old one', status: 'active', at, source: 'tea', expires: at},
      {id: 'l4', text: 'Gone', status: 'retired', at, source: 'tea'},
    ],
  }, Date.parse(at) + 1);
  assert.deepEqual(v.waiting, [
    {id: 'a1', kind: 'command', at, text: 'the voice is picked', paid: true, outward: false, command: 'vp explainer voice tea', quote: '900 credits', slug: 'tea'},
    {id: 'a2', kind: 'lesson', at, text: 'Say numbers in lakh', paid: false, outward: false, level: 'platform', why: 'you asked twice'},
    {id: 'a3', kind: 'command', at, text: 'music', paid: true, outward: false, command: 'vp explainer music tea', failed: 'over the limit'},
  ]);
  assert.deepEqual(v.lessons.map((l) => l.id), ['l2']);
  assert.equal(slugOf({run: 'lead-../x'}), undefined);
});

test('the inbox routes work on the harness\'s own store: approve and retire a lesson, decline, and run a command as a job', async () => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-inbox-')), 'chan');
  process.env.HARNESS_PLATFORM_STORE = join(root, '..', 'every'); // never the owner's own
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  mkdirSync(join(root, 'videos', 'tea'), {recursive: true});
  await askAsLead(root, 'tea', [
    ['memory_propose', {text: 'Say numbers in lakh and crore', source: 'tea', why: 'the owner asked twice'}],
    ['memory_propose', {text: 'Always start with a joke', source: 'tea', why: 'it worked once'}],
    ['request_approval', {argv: ['explainer', 'voice', 'tea', '--confirm'], reason: 'the voice is picked'}],
  ]);
  class HttpError extends Error { constructor(public code: number, m: string) { super(m); } }
  let sent: any, body: any = {}; const jobs: any[] = [];
  const route = inboxRoutes({HttpError, send: (_r, _c, b) => { sent = b; }, readBody: async () => body, vp: VP, channelJobs: '_channel', isVideo: (_c, x) => x === 'tea',
    startJob: (o) => { jobs.push([o.slug, o.args]); return {id: 'j'} as never; }});
  const c = {channel: 'k', root, ch: loadChannelAt(root)};
  const call = async (method: string, path: string, action?: string, level?: string) => { body = {action, level}; assert.ok(await route({method} as never, {} as never, ['api', 'channels', 'k', 'inbox', ...path.split('/').filter(Boolean)], c)); return sent; };
  const waiting = (await call('GET', '')).waiting as {id: string; text: string; slug?: string}[];
  const [good, bad, cmd] = ['Say numbers in lakh and crore', 'Always start with a joke', 'the voice is picked'].map((t) => waiting.find((w) => w.text === t)!);
  assert.deepEqual([waiting.length, good.slug, bad.slug, cmd.slug], [3, 'tea', 'tea', 'tea']);
  assert.deepEqual((await call('POST', `requests/${good.id}`, 'approve')).lessons.map((l: {text: string}) => l.text), ['Say numbers in lakh and crore']);
  assert.deepEqual((await call('POST', `requests/${bad.id}`, 'decline')).waiting.map((w: {id: string}) => w.id), [cmd.id]);
  await call('POST', `requests/${cmd.id}`, 'approve');
  assert.deepEqual(jobs, [['tea', ['harness', 'approve', cmd.id]]], 'nothing ran here: the job runs it');
  await assert.rejects(call('POST', `requests/${good.id}`, 'approve'), /already done/);
  // approved for another level than proposed: it moves there, and another channel has it too
  await askAsLead(root, 'tea', [['memory_propose', {text: 'Never open with a greeting', source: 'tea'}]]);
  const greet = (await call('GET', '')).waiting.find((w: {kind: string}) => w.kind === 'lesson');
  assert.equal(greet.level, 'channel');
  await assert.rejects(call('POST', `requests/${greet.id}`, 'approve', 'world'), /level: one of/);
  await call('POST', `requests/${greet.id}`, 'approve', 'platform');
  const other = join(root, '..', 'other');
  writeChannel(other, renderChannel({name: 'Other', handle: '@other', languages: ['en']}, repo));
  assert.ok(await route({method: 'GET'} as never, {} as never, ['api', 'channels', 'o', 'inbox'], {channel: 'o', root: other, ch: loadChannelAt(other)}));
  assert.deepEqual(sent.lessons.map((l: {text: string; level: string}) => [l.text, l.level]), [['Never open with a greeting', 'platform']]);
  await call('POST', `lessons/${sent.lessons[0].id}`, 'retire');
  const {lessons: [lesson]} = await call('GET', '');
  assert.deepEqual((await call('POST', `lessons/${lesson.id}`, 'retire')).lessons, []);
});
