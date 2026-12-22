import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, lstatSync, mkdirSync, mkdtempSync, readlinkSync, realpathSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderChannel, writeChannel} from '../src/scaffold/channel';
import {choose, judge, nextMove, play, testLeads, TEST_STEPS, type StudioApi} from '../src/studio/selftest';
import {charges, copyChannel, setLead, testEnv} from '../cli/studio-test';
import {readModels} from '../src/studio/profile';
import {loadChannelAt} from '../src/studio/channels';
import {agentRunRefusal} from '../src/agents/guard';
import type {ChatBlock, ChatMessage, PickOption, ToolJob, VideoView} from '../src/studio/api-types';

const repo = fileURLToPath(new URL('..', import.meta.url));
const card = (step: string, options: Partial<PickOption>[], picked?: string): ChatBlock => ({kind: 'pick', step, options: options.map((o, i) => ({id: `o${i}`, title: `Option ${i}`, ...o})), ...(picked ? {picked} : {})});
const msg = (id: string, blocks: ChatBlock[] = [], more: Partial<ChatMessage> = {}): ChatMessage => ({id, role: 'claude', at: '', text: '', status: 'done', blocks, ...more});
const job = (label: string, status: ToolJob['status']): ToolJob => ({id: label, slug: 's', label, command: '', status, queuedAt: '', log: [], ...(status === 'failed' ? {code: 1} : {})});
const view = (messages: ChatMessage[], more: Partial<VideoView> = {}) => ({slug: 's', title: 's', steps: [], jobs: [], busy: false, files: {folder: 'videos/s'}, chat: {version: 2, slug: 's', messages}, shorts: [], updated: 0, ...more}) as unknown as VideoView;

test('the stand-in owner never picks anything paid', () => {
  assert.equal(choose(card('voice', [{voice: 'abc', recommended: true}, {voice: 'mac-draft'}]) as never)?.voice, 'mac-draft');
  assert.equal(choose(card('voice', [{voice: 'abc', recommended: true}]) as never), undefined);
  assert.equal(choose(card('music', [{music: 'calm', recommended: true}, {title: 'No music'}]) as never)?.title, 'No music');
  assert.equal(choose(card('audit', [{audit: 2, recommended: true}, {audit: 0, title: 'Skip'}]) as never)?.title, 'Skip');
  assert.equal(choose(card('story', [{}, {recommended: true}]) as never)?.id, 'o1');
  const m = nextMove(view([msg('a', [card('voice', [{voice: 'abc'}])])]));
  assert.ok(m.do === 'say' && /mac-draft/.test(m.text));
});

test('the next move: wait while anything runs, answer the live card, end at the publish card', () => {
  const story = msg('a', [card('story', [{recommended: true}])]);
  assert.equal(nextMove(view([story], {busy: true})).do, 'wait');
  assert.equal(nextMove(view([story], {jobs: [job('Build the video', 'running')]})).do, 'wait');
  assert.deepEqual(nextMove(view([story])), {do: 'pick', message: 'a', block: 0, option: {id: 'o0', title: 'Option 0', recommended: true}, step: 'story'});
  // An older card of the same step, or one from before a round divider, is not live.
  assert.equal(nextMove(view([story, msg('b', [card('story', [{}], 'o0')])])).do, 'say');
  assert.equal(nextMove(view([story, msg('r', [], {role: 'studio', round: 2})])).do, 'say');
  const done = {files: {folder: 'videos/s', video: 'out/s.mp4'}};
  const review = nextMove(view([msg('c', [card('review', [{recommended: true}, {approve: true}])])], done));
  assert.ok(review.do === 'pick' && review.option.approve, 'the review is approved, not sent back for fixes');
  const publish: ChatBlock = {kind: 'publish', title: 't', description: '', tags: [], thumbnails: []};
  assert.equal(nextMove(view([msg('p', [publish])], done)).do, 'say', 'the Shorts come after the publish card');
  assert.equal(nextMove(view([msg('p', [publish])], {...done, shorts: [{id: '1', title: 't', from: 0, to: 20, file: 'x.mp4'}]})).do, 'finish');
  assert.equal(nextMove(view([msg('p', [publish])])).do, 'say', 'a publish card without a final video is not the end');
});

/** A studio in memory: each answer shows the next view. */
const fake = (views: VideoView[], images = {approved: true, ready: true, shots: [] as unknown[]}) => {
  const did: string[] = [];
  let i = 0;
  const next = async (what: string) => { did.push(what); i = Math.min(i + 1, views.length - 1); };
  const api: StudioApi = {view: async () => views[i], pick: (m, b, o) => next(`pick ${m}/${b}/${o}`), say: () => next('say'), images: async () => images,
    approveImages: async () => { images.approved = true; await next('approve'); }, stop: async () => { did.push('stop'); }};
  return {api, did};
};
const quick = {maxMs: 1e6, pollMs: 0};

test('play: picks through to the video, approves the images board, and says why a stuck one stopped', async () => {
  const done = view([msg('p', [{kind: 'publish', title: 't', description: '', tags: [], thumbnails: []}])], {files: {folder: 'v', video: 'x.mp4'}, shorts: [{id: '1', title: 't', from: 0, to: 20, file: 'x.mp4'}]});
  const images = {...view([]), steps: [{id: 'images', name: 'Images', kind: 'you', state: 'now', from: []}]} as VideoView;
  const a = fake([view([msg('a', [card('story', [{}])])]), images, done], {approved: false, ready: true, shots: [{}]});
  const r = await play(a.api, quick);
  assert.equal(r.ended, 'finished');
  assert.deepEqual(a.did, ['pick a/0/o0', 'approve']);
  const old = {...job('Facts via the harness', 'done'), id: 'v.1'}, late12 = {...job('Cut the Shorts', 'done'), id: 'v.2'};
  const b = await play(fake([view([], {jobs: [old]}), {...done, jobs: [late12]}]).api, quick);
  assert.deepEqual(b.view.jobs.map((j) => j.label), ['Facts via the harness', 'Cut the Shorts'], 'jobs the studio no longer lists still count');
  const s = fake([view([msg('a', [], {text: 'I am not sure.'})])]);
  const stuck = await play(s.api, quick);
  assert.equal(stuck.ended, 'stuck');
  assert.match(stuck.why!, /I am not sure/);
  assert.equal(s.did.length, 3);
  let t = 0;
  const slow = fake([view([], {busy: true})]);
  const late = await play(slow.api, {maxMs: 60_000, now: () => (t += 20_000), sleep: async () => undefined});
  assert.equal(late.ended, 'timeout');
  assert.deepEqual(slow.did, ['stop'], 'the agent is stopped when the time is up');
});

test('judge: works only when every step ran through the harness, there is a real video, and nothing was charged', () => {
  const jobs = TEST_STEPS.map((s) => job(`${s[0].toUpperCase()}${s.slice(1)} via the harness`, 'done'));
  const ok = {video: {seconds: 27, audio: true}, check: [], qa: ['loudness: quiet'], charged: [], ownScenes: false};
  const o = {minutes: 12, steps: TEST_STEPS, tools: true};
  const played = (j: ToolJob[], m: ChatMessage[] = []) => ({ended: 'finished' as const, picks: [], view: view(m, {jobs: j})});
  assert.deepEqual(judge('claude', played(jobs), ok, o), {name: 'claude', ok: true, problems: [], notes: ['qa: loudness: quiet'], minutes: 12, picks: [], harness: [...TEST_STEPS], seconds: 27});
  assert.match(judge('codex', played(jobs.filter((j) => j.label !== 'Facts via the harness')), ok, o).problems.join(), /facts did not run through the harness/);
  const without = jobs.filter((j) => !/^(Topic|Look|Scenes)/.test(j.label));
  assert.ok(judge('codex', played(without), ok, o).ok, 'a video that needed no look or scenes is fine');
  assert.ok(judge('codex', played([...without, job('Render 3D scenes', 'done')]), ok, o).ok, 'library scenes need no scene code');
  assert.match(judge('codex', played(without), {...ok, ownScenes: true}, o).problems.join(), /scenes did not run/);
  assert.match(judge('codex', played(without, [msg('l', [card('look', [{}], 'o0')])]), ok, o).problems.join(), /look did not run/);
  assert.match(judge('codex', played(jobs), {...ok, charged: ['elevenlabs voice']}, o).problems.join(), /charged: elevenlabs/);
  assert.match(judge('codex', played(jobs), {...ok, video: undefined}, o).problems.join(), /no final video/);
  assert.match(judge('agy', played(jobs, [msg('a', [], {trail: ['Harness tools not added: x']})]), ok, o).problems.join(), /not added/);
  assert.ok(!judge('agy', played([...jobs, job('Build the video', 'failed')]), ok, o).ok);
  const healed = judge('agy', played([...jobs, job('Build the video', 'failed'), job('Build the video', 'done')]), ok, o);
  assert.ok(healed.ok && healed.notes.some((n) => /Build the video failed/.test(n)));
});

test('the copy has no videos, keys or way back into the channel', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'vp-selftest-'))), src = join(dir, 'chan'), to = join(dir, 'copy');
  writeChannel(src, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  const ch = loadChannelAt(src);
  mkdirSync(join(src, ch.paths.videos, 'old'), {recursive: true});
  writeFileSync(join(src, '.env'), 'ELEVENLABS_API_KEY=not-real\nMY_OWN_SECRET=not-real\n');
  mkdirSync(join(src, 'media'), {recursive: true});
  mkdirSync(join(src, 'scenes', 'public'), {recursive: true});
  symlinkSync(join(src, 'media'), join(src, 'scenes', 'public', 'media'), process.platform === 'win32' ? 'junction' : undefined);
  copyChannel(src, to);
  assert.ok(!existsSync(join(to, '.env')) && !existsSync(join(to, ch.paths.videos, 'old')) && existsSync(join(to, ch.paths.videos)));
  assert.ok(lstatSync(join(to, 'scenes', 'public', 'media')).isSymbolicLink());
  assert.equal(realpathSync(readlinkSync(join(to, 'scenes', 'public', 'media'))), join(to, 'media'));
  setLead(to, 'codex', true);
  const m = readModels(to);
  assert.deepEqual([m.chat, m.research, m.story, m.harness?.lead, m.harness?.cmd], ['codex', 'codex', 'codex', true, undefined]);
  assert.equal(readModels(src).chat === 'codex', false, 'the real channel keeps its settings');
  setLead(to, 'agy', false);
  assert.equal(readModels(to).harness, undefined);
  const env = testEnv(dir, src, {PATH: 'x', ELEVENLABS_API_KEY: 'a', MY_OWN_SECRET: 'b', STUDIO_CLAUDE_API_KEY: '1', OPENAI_API_KEY: 'c', VP_STUDIO_PROXY: 'd'});
  assert.deepEqual(Object.keys(env).sort(), ['PATH', 'VOICE_LEDGER', 'VP_CONFIG_DIR']);
  writeFileSync(env.VOICE_LEDGER!, '{"provider":"anthropic","kind":"claude"}\n{"provider":"render","kind":"render"}\n{"provider":"elevenlabs","kind":"voice"}\n');
  assert.deepEqual(charges(env.VOICE_LEDGER!), ['elevenlabs voice']);
});

test('test engines, and an agent never starts a studio', () => {
  assert.deepEqual(testLeads('claude, codex:gpt-6.2,claude'), [{name: 'claude', lead: 'account'}, {name: 'codex:gpt-6.2', lead: 'codex:gpt-6.2'}]);
  assert.match(agentRunRefusal('studio', ['test'], {VP_AGENT_RUN: '1'})!, /owner/);
});
