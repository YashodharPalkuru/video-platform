import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, mkdtempSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderChannel, writeChannel} from '../src/scaffold/channel';
import {loadChannelAt} from '../src/studio/channels';
import {StudioChat, type Ctx} from '../cli/studio-chat';
import {agentOnce} from '../src/studio/onboard';
import {planLimit} from '../src/agents';
import {agentRunRefusal} from '../src/agents/guard';
import {codexArgs, codexParser, unwrap} from '../src/agents/codex';
import {agentDefaultModel, agentRunModel} from '../src/agents/setup';
import {directorPrompt} from '../src/studio/director';
import {writeFileSync} from 'node:fs';
import {helperPrompt} from '../src/explainer/helpers';

const repo = fileURLToPath(new URL('..', import.meta.url));
const FAKE = join(repo, 'test/fixtures/agents/fake-agent.mjs');
// The fake agent is a Node script started as a binary: Windows cannot spawn a .mjs without a shell (spawn EFTYPE), like
// the POSIX fake codex in agents.test.ts, so these run on macOS and Linux.
const POSIX = {skip: process.platform === 'win32' ? 'the fake agent is a script spawned as a binary' : false};
const log = () => join(mkdtempSync(join(tmpdir(), 'vp-lead-')), 'args.jsonl');
const runs = (f: string) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
const until = async (f: () => boolean, ms = 10_000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 25)); } };

const channel = (): Ctx => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-lead-')), 'chan');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  return {channel: 'k', root, ch: loadChannelAt(root), slug: 'microwave'};
};
const chatWith = (lead: string, bins: Record<string, string> = {codex: FAKE, agy: FAKE}) => new StudioChat({
  agent: (id) => (bins[id] ? {bin: bins[id]} : null), lead: () => lead, platform: repo, vp: 'vp',
});

test('vp refuses paid and outward commands in an agent run, and only there', () => {
  const env = {VP_AGENT_RUN: '1'};
  assert.match(agentRunRefusal('voice', ['microwave', '--final', '--confirm'], env)!, /owner does that/);
  assert.match(agentRunRefusal('publish', ['microwave', '--upload'], env)!, /--upload/);
  assert.ok(agentRunRefusal('push', [], env));
  assert.ok(agentRunRefusal('store', ['push'], env));
  assert.ok(agentRunRefusal('youtube', ['dub', 'x'], env));
  assert.equal(agentRunRefusal('youtube', ['status'], env), undefined);
  assert.equal(agentRunRefusal('explainer', ['status', 'microwave'], env), undefined);
  assert.equal(agentRunRefusal('voice', ['microwave', '--final', '--confirm'], {}), undefined, 'the studio\'s own jobs (owner clicks) are not agent runs');
});

test('codex: the shell wrapper is cut from commands; the lead may use the network, a check may not', () => {
  assert.equal(unwrap("/bin/zsh -lc 'ls videos'"), 'ls videos');
  assert.equal(unwrap('ls videos'), 'ls videos');
  assert.equal(unwrap('/bin/zsh -lc "node \\"/p/cli/vp.mjs\\" --channel . helper story mw \\"3 scripts\\""'), 'node "/p/cli/vp.mjs" --channel . helper story mw "3 scripts"');
  assert.equal(unwrap("bash -lc 'echo '\\''hi'\\'''"), "echo 'hi'");
  // A long command (a helper) shows when it starts, not only when it ends; its end shows only when it failed.
  const p = codexParser();
  assert.equal(p(JSON.stringify({type: 'item.started', item: {id: 'i1', type: 'command_execution', command: "/bin/zsh -lc 'vp helper critic mw x'"}})).log, '→ Bash vp helper critic mw x');
  assert.deepEqual(p(JSON.stringify({type: 'item.completed', item: {id: 'i1', type: 'command_execution', command: "/bin/zsh -lc 'vp helper critic mw x'", exit_code: 0}})), {});
  assert.match(p(JSON.stringify({type: 'item.completed', item: {id: 'i2', type: 'command_execution', command: 'ls', exit_code: 0}})).log!, /→ Bash ls/);
  assert.ok(codexArgs({prompt: 'P', addDirs: [], network: true}).includes('sandbox_workspace_write.network_access=true'));
  assert.ok(!codexArgs({prompt: 'P', addDirs: [], network: true, readOnly: true}).includes('sandbox_workspace_write.network_access=true'));
});

test('one-off jobs run on the agent the model names; a blank answer and a hang are errors with a reason', POSIX, async () => {
  const f = log();
  process.env.FAKE_AGENT_LOG = f;
  const run = {bin: '/nonexistent/claude', binFor: () => FAKE};
  process.env.FAKE_AGENT = 'codex';
  assert.match(await agentOnce({...run, model: 'codex:gpt-6.2'}, 'P', tmpdir()), /Three topics/);
  const a = runs(f)[0];
  assert.deepEqual([a.args.slice(0, 2), a.agentRun, a.args.includes('read-only'), a.args.at(-1)], [['exec', '--json'], '1', true, 'P']);
  process.env.FAKE_AGENT = 'agy-denied';
  await assert.rejects(agentOnce({...run, model: 'agy'}, 'P', tmpdir()), /Antigravity.*did not answer: .*needed permission for Bash/);
  process.env.FAKE_AGENT = 'hang';
  await assert.rejects(agentOnce({...run, model: 'agy'}, 'P', tmpdir(), [], 300), /stopped: no answer within 1 min/);
  delete process.env.FAKE_AGENT; delete process.env.FAKE_AGENT_LOG;
});

test('files go with a message, wait with a queued one, and leave with it when it is taken back', POSIX, async () => {
  const c = channel(), f = log(), up = join(c.root, c.ch.paths.videos, c.slug, 'uploads');
  mkdirSync(up, {recursive: true});
  const file = (name: string) => { writeFileSync(join(up, name), 'x'); return {name, path: `uploads/${name}`, kind: 'document' as const, bytes: 1}; };
  process.env.FAKE_AGENT_LOG = f; process.env.FAKE_AGENT = 'codex';
  const chat = chatWith('codex');
  chat.ask(c, '', undefined, undefined, {files: [file('a.txt')]});
  const s = chat.queue(c, 'and this one', undefined, undefined, [file('b.txt')]), q = s.messages.find((m) => m.queued)!;
  assert.equal(q.files?.[0].name, 'b.txt');
  chat.unqueue(c, q.id);
  assert.deepEqual([existsSync(join(up, 'a.txt')), existsSync(join(up, 'b.txt'))], [true, false]);
  await until(() => !chat.busy(c));
  assert.match(runs(f)[0].args.at(-1), /The owner attached:\n- \S+uploads\/a\.txt/);
  const end = chat.get(c).messages;
  assert.equal(end.find((m) => m.role === 'you')!.files?.length, 1);
  assert.ok(Date.parse(end.at(-1)!.endedAt!) >= Date.parse(end.at(-1)!.at));
  delete process.env.FAKE_AGENT; delete process.env.FAKE_AGENT_LOG;
});

test('the lead: the channel\'s model when the video starts, then kept; Codex answers, resumes its own session, is priced', POSIX, async () => {
  const c = channel();
  const f = log();
  process.env.FAKE_AGENT_LOG = f; process.env.FAKE_AGENT = 'codex';
  const chat = chatWith('codex:gpt-6.2');
  assert.equal(chat.view(c).lead, 'codex:gpt-6.2', 'before the first message: the channel\'s value, still open');
  chat.setLead(c, 'codex:gpt-6.2-sol');
  chat.ask(c, 'How does a microwave heat food?');
  assert.throws(() => chat.setLead(c, 'opus'), /kept for the whole video/);
  await until(() => !chat.busy(c));
  let s = chat.get(c);
  const reply = s.messages.at(-1)!;
  assert.equal(reply.status, 'done', reply.text);
  assert.equal(reply.blocks?.[0]?.kind, 'pick');
  assert.deepEqual([s.lead, s.leadLocked, s.session], ['codex:gpt-6.2-sol', true, 'T-1']);
  assert.match(reply.model ?? '', /OpenAI Codex gpt-6\.2-sol/);
  const first = runs(f)[0];
  assert.ok(first.args.includes('-m') && first.args.includes('gpt-6.2-sol'));
  assert.equal(first.agentRun, '1', 'vp refuses paid steps inside the lead\'s run');
  assert.ok(first.args.includes('sandbox_workspace_write.network_access=true'), 'scene installs work');
  // Setup changes later: this video keeps its lead and its session.
  const chat2 = chatWith('agy');
  chat2.ask(c, 'the first one');
  await until(() => !chat2.busy(c));
  const second = runs(f)[1];
  assert.deepEqual(second.args.slice(second.args.indexOf('resume'), second.args.indexOf('resume') + 2), ['resume', 'T-1']);
  s = chat2.get(c);
  assert.equal(s.lead, 'codex:gpt-6.2-sol');
  const ledger = readFileSync(join(c.root, c.ch.paths.ledger), 'utf8');
  assert.match(ledger, /codex/); assert.match(ledger, /microwave/);
  delete process.env.FAKE_AGENT; delete process.env.FAKE_AGENT_LOG;
});

test('a lead without live messages: a message sent while it works waits in the queue and goes next', POSIX, async () => {
  const c = channel();
  process.env.FAKE_AGENT = 'codex';
  const chat = chatWith('codex');
  chat.ask(c, 'start');
  const s = chat.queue(c, 'and make it short');
  assert.ok(s.messages.at(-1)!.queued, 'queued, not lost');
  await until(() => !chat.busy(c) && !chat.get(c).messages.some((m) => m.queued) && chat.get(c).messages.filter((m) => m.status === 'done').length === 2);
  delete process.env.FAKE_AGENT;
});

test('Antigravity blocked by a permission: the studio sends it on twice, then the chat shows why', POSIX, async () => {
  const c = channel();
  process.env.FAKE_AGENT = 'agy-denied';
  const chat = chatWith('agy');
  chat.ask(c, 'start');
  await until(() => !chat.busy(c) && chat.get(c).messages.at(-1)!.status === 'failed');
  const m = chat.get(c).messages.at(-1)!;
  assert.equal(chat.get(c).messages.filter((x) => x.role === 'you' && x.text.startsWith('The studio went on: ')).length, 2);
  assert.match(m.text, /needed permission for Bash/);
  delete process.env.FAKE_AGENT;
});

test('a lead that is not set up says so; a chat from before kept leads stays on Claude', () => {
  const c = channel();
  assert.throws(() => chatWith('agy', {}).ask(c, 'hi'), /Antigravity.*not ready/);
  const chat = chatWith('codex');
  // An old chat file: a Claude session, no lead recorded.
  (chat as unknown as {save: (c: Ctx, s: object) => void}).save(c, {version: 2, slug: c.slug, messages: [], session: 'S-old', sessionRoot: c.root});
  assert.equal(chat.leadOf(c), 'account');
});

test('helpers: one prompt for any agent, read-only, the job\'s role and the owner\'s ask', () => {
  const p = helperPrompt({job: 'critic', slug: 'microwave', videosDir: 'videos', platform: '/p/', ask: 'judge story-drafts.md'});
  assert.match(p, /You are the critic/); assert.match(p, /\/p\/skills\/video-explainer\/SKILL\.md/); assert.match(p, /Only read/); assert.match(p, /judge story-drafts\.md$/);
});

test('an unnamed Codex model is priced from ~/.codex/config.toml; the lead waits for its helpers', () => {
  const home = mkdtempSync(join(tmpdir(), 'vp-codex-'));
  writeFileSync(join(home, 'config.toml'), 'model = "gpt-6.2-sol"\n[x]\nmodel = "other"\n');
  assert.equal(agentDefaultModel('codex', {CODEX_HOME: home}), 'gpt-6.2-sol');
  assert.equal(agentDefaultModel('agy', {CODEX_HOME: home}), undefined);
  // The run's own session file wins: a config without a model line still gets its price.
  const d = new Date(), day = join(home, 'sessions', String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'));
  mkdirSync(day, {recursive: true});
  writeFileSync(join(day, 'rollout-x-01a2-9e.jsonl'), '{"type":"turn_context","payload":{"model":"gpt-6.3-astra"}}\n');
  assert.equal(agentRunModel('codex', '01a2-9e', {CODEX_HOME: home}), 'gpt-6.3-astra');
  assert.equal(agentRunModel('codex', 'other', {CODEX_HOME: home}), 'gpt-6.2-sol');
  const p = directorPrompt({slug: 'mw', videosDir: 'videos', outDir: 'out', platform: '/p', vp: 'vp', text: 'hi', first: true, now: 'now', files: []});
  assert.match(p, /run them in the foreground and wait for the answer/);
});

test('Setup catalogue: a saved value splits into company + model and back; every model value is valid', async () => {
  const {CATALOGUE, joinValue, splitValue} = await import('../src/agents/catalogue');
  const {Explainer} = await import('../src/explainer/config');
  assert.deepEqual(splitValue('opus'), {provider: 'claude', id: 'opus'});
  assert.deepEqual(splitValue('codex'), {provider: 'codex', id: 'default'});
  assert.deepEqual(splitValue('agy:gemini-4-neon'), {provider: 'agy', id: 'gemini-4-neon'});
  assert.deepEqual(splitValue(undefined), {provider: 'claude', id: 'account'});
  for (const m of CATALOGUE) {
    const v = joinValue(m.provider, m.id);
    assert.deepEqual(splitValue(v), {provider: m.provider, id: m.id}, v);
    assert.ok(Explainer.safeParse({chat: v}).success, `${v} saves`);
  }
  assert.ok(CATALOGUE.find((m) => m.id === 'gpt-6.2-sol')?.price, 'priced from prices.ts');
});

test('a queued message the agent is not ready for stays in the queue, with a note', () => {
  const c = channel(), bins: Record<string, string> = {};
  const chat = new StudioChat({agent: (id) => (bins[id] ? {bin: bins[id]} : null), lead: () => 'codex', platform: repo, vp: 'vp'});
  const f = join(c.root, c.ch.paths.out, 'studio', 'chat', `${c.slug}.json`);
  mkdirSync(join(f, '..'), {recursive: true});
  writeFileSync(f, JSON.stringify({version: 2, slug: c.slug, messages: [{id: 'q-1', role: 'you', at: '', text: 'make it shorter', queued: true}, {id: 'q-2', role: 'you', at: '', text: 'second', queued: true}]}));
  const s = chat.sendNow(c, 'q-1');
  assert.deepEqual(s.messages.filter((m) => m.queued).map((m) => m.text), ['make it shorter', 'second']);
  assert.ok(s.messages.some((m) => m.role === 'studio' && /waiting, it was not sent/.test(m.text)));
});

test('each agent\'s words for a used-up plan are known; a busy server or a failed command is not one', () => {
  assert.equal(planLimit('claude', "You've hit your session limit · resets 3:45pm"), "You've hit your session limit · resets 3:45pm");
  assert.equal(planLimit('claude', "harness: run r1 failed (You've hit your weekly limit · resets Mon); trace /x/trace.jsonl"), "You've hit your weekly limit · resets Mon");
  assert.ok(planLimit('codex', 'You’ve hit your usage limit. Try again at 7 PM.'));
  assert.ok(planLimit('agy', 'Individual quota reached. Please upgrade your subscription to increase your limits.'));
  for (const t of ['API Error: Repeated 529 Overloaded errors', 'Server is temporarily limiting requests', 'exit 1: no such file']) assert.equal(planLimit('claude', t), undefined, t);
});

test('the lead\'s plan runs out: the owner is offered another AI, and only their click hands the video over', POSIX, async () => {
  const c = channel(), f = log();
  process.env.FAKE_AGENT_LOG = f; process.env.FAKE_AGENT = 'codex';
  const chat = new StudioChat({agent: () => ({bin: FAKE}), lead: () => 'codex', platform: repo, vp: 'vp', others: (id) => (id === 'codex' ? [{lead: 'agy', label: 'Antigravity'}] : [])});
  const idle = () => until(() => !chat.busy(c));
  chat.ask(c, 'How does a microwave heat food?'); await idle();
  process.env.FAKE_AGENT = 'plan-out';
  chat.ask(c, 'Make the second one funnier'); await idle();
  const m = chat.get(c).messages.at(-1)!;
  assert.match(m.text, /has used up its plan for now: "You’ve hit your usage limit\. Try again at 7:00 PM\."/);
  assert.deepEqual([m.status, m.limit], ['failed', {agent: 'codex', others: [{lead: 'agy', label: 'Antigravity'}]}]);
  assert.equal(chat.get(c).lead, 'codex', 'nothing changes by itself');
  assert.throws(() => chat.takeOver(c, m.id, 'opus'), /not offered/);
  chat.takeOver(c, m.id, 'agy'); await idle();
  const s = chat.get(c), run = runs(f).at(-1), prompt = run.args.join(' ');
  assert.deepEqual([s.lead, s.session, s.messages.at(-1)!.text], ['agy', 'A-1', 'Going on.']);
  assert.equal(s.messages.filter((x) => x.text === 'Make the second one funnier').length, 1, 'the owner\'s message goes again, it is not said twice');
  assert.match(prompt, /You take over this video from another AI/); assert.match(prompt, /Owner: How does a microwave heat food\?/); assert.match(prompt, /offered for topic: A \| B; no pick yet/);
  assert.match(prompt, /The owner says: Make the second one funnier/);
  assert.throws(() => chat.takeOver(c, m.id, 'agy'), /already carries on/);
  // a step that stopped for the same reason: the offer comes with its job, to run again on the new lead
  const d = channel(), chat2 = new StudioChat({agent: () => ({bin: FAKE}), lead: () => 'codex', platform: repo, vp: 'vp', others: () => [{lead: 'agy', label: 'Antigravity'}]});
  assert.equal(chat2.jobLimit(d, 'Story via the harness', 'story-drafts.md was not written', 'j1'), false);
  assert.equal(chat2.jobLimit(d, 'Story via the harness', 'harness: run r failed (You’ve hit your usage limit.); trace x', 'j1'), true);
  assert.equal(chat2.takeOver(d, chat2.get(d).messages.at(-1)!.id, 'agy').job, 'j1');
  delete process.env.FAKE_AGENT; delete process.env.FAKE_AGENT_LOG;
});
