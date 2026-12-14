#!/usr/bin/env node
/**
 * A stand-in coding agent for the studio end-to-end test (scripts/e2e/run.mjs). It answers like the real CLI
 * (Claude Code stream-json, or Codex `exec --json` when called as `codex exec`) and writes each step's files from
 * examples/minimal's "hello" video, so Autopilot can walk Topic -> draft render with no model and no sign-in.
 * Every call is appended to $E2E_AGENT_LOG (argv minus the prompt, prompt's first line) for the test to check.
 */
import {appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const hello = join(here, '..', '..', 'examples', 'minimal', 'videos', 'hello');
const argv = process.argv.slice(2);
const codex = argv[0] === 'exec';
if (argv[0] === '--version') { console.log(codex ? 'codex-cli 0.0.0-fake' : '9.9.9 (Fake Claude Code)'); process.exit(0); }
if (argv[0] === '--help') { console.log('--permission-prompts'); process.exit(0); }
if (argv[0] === 'auth' || argv[0] === 'login') { console.log('Logged in using claude.ai subscription (fake)'); process.exit(0); }

const prompt = codex ? argv.at(-1) : argv[argv.indexOf('-p') + 1] ?? '';
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const session = flag('--session-id') ?? flag('--resume') ?? (codex && argv.includes('resume') ? argv[argv.indexOf('resume') + 1] : undefined) ?? randomUUID();
if (process.env.E2E_AGENT_LOG) appendFileSync(process.env.E2E_AGENT_LOG, JSON.stringify({agent: codex ? 'codex' : 'claude', args: argv.filter((a) => a !== prompt), first: prompt.split('\n')[0].slice(0, 200)}) + '\n');

const slug = /video "([^"]+)"/.exec(prompt)?.[1] ?? /video ([a-z0-9-]+)/.exec(prompt)?.[1];
const vdir = slug ? join(process.cwd(), 'videos', slug) : undefined;
const put = (rel, text) => { const f = join(vdir, rel); mkdirSync(dirname(f), {recursive: true}); writeFileSync(f, text); };
const json = (rel, fix) => { const o = JSON.parse(readFileSync(join(hello, rel), 'utf8')); fix(o); put(rel, JSON.stringify(o, null, 1) + '\n'); };
const frame = (rel) => { const f = join(vdir, rel); mkdirSync(dirname(f), {recursive: true}); copyFileSync(join(here, 'frame.png'), f); };

const verdict = '{"approve": true, "reason": "Matches the gate (fake agent).", "fix": ""}';
let answer = 'Done.';
const step = /Run the "([^"]+)" step/.exec(prompt)?.[1];
// The Watch gate's reviewers (vp watch-gate): a watch verdict. E2E_WATCH_EXPLAINS sets the explains score (default 8, passes).
if (/^You are reviewing the MOTION/m.test(prompt)) {
  const e = Number(process.env.E2E_WATCH_EXPLAINS ?? 8);
  answer = JSON.stringify({lines: [{t: '0:00.5', says: 'first line', screen: 'the title builds', acts_out: e >= 7}], scores: {explains: e, sync: 8, focus: 8, continuity: 8, calm: 8},
    worst: e >= 7 ? [] : ['0:01.0 the label swaps while nothing acts out the line (fake agent)'], verdict: 'fake agent verdict'});
} else if (/^You are reviewing|Check it before the video moves on/m.test(prompt)) answer = `Looks right.\n${verdict}`;
else if (/^Next: the "/m.test(prompt)) answer = 'Brief: follow the skill; keep the hello structure; two scenes.';
else if (vdir && step) {
  ({
    Topic: () => put('brief.md', `# Hello platform\n\nAngle: one engine runs many channels.\nAudience: platform smoke test.\nHook: "One platform, any channel."\n`),
    Research: () => { put('research.md', '# Research\n\nNo factual numbers: the two bar values are illustrative.\n'); json('claims.json', (o) => { o.story = slug; }); },
    Script: () => { put('script.md', '# Hello platform\n\n## Story\n- Question: can one platform run any channel?\n- Character: you, with three channels to run\n- Wrong intuition: each channel needs its own tool\n- Running example: the channel\n- Clues: three tools, one engine, a test run\n- Reveal: one engine\n- Payoff: any channel\n\n## open\nYou run one platform, any channel.\n\n## bars\nThree channels for you, one engine.\n'); put('beats.md', '# Beats\n\n| Scene id | Narration | Picture | On-screen text | Claim |\n|---|---|---|---|---|\n| open | You run one {#name}platform, any channel. | title card | Any channel | - |\n| bars | Three {#a}channels for you, {#b}one engine. | channels vs engines | One engine | - |\n'); },
    Media: () => { put('media/shots.json', JSON.stringify({video: slug, shots: []}, null, 1) + '\n'); frame('media/sheet.png'); },
    Visuals: () => { put('visuals/visual-plan.md', '# Visual plan\n\nTitle card, then a two-bar chart.\n'); frame('visuals/frames/open.png'); json('storyboard.json', (o) => { o.meta.slug = slug; delete o.approved; }); },
    Thumbnail: () => frame('thumbnails/a.png'),
    Localize: () => put('localize/review.md', '# Translation review\n\nes: checked against en, same meaning.\n'),
    'Publish pack': () => put('publish/pack.md', '# Publish pack\n\nTitle: Hello platform\n\nDescription: one engine, any channel.\n'),
  }[step] ?? (() => {}))();
  answer = `${step} done: files written (fake agent).`;
}

const usage = {input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 5000, cache_creation_input_tokens: 400};
const out = codex ? [
  {type: 'thread.started', thread_id: session},
  {type: 'turn.started'},
  {type: 'item.completed', item: {id: 'i0', type: 'agent_message', text: answer}},
  {type: 'turn.completed', usage: {input_tokens: 6200, cached_input_tokens: 5000, output_tokens: 300, reasoning_output_tokens: 0}},
] : [
  {type: 'system', subtype: 'init', session_id: session, model: flag('--model') ?? 'claude-sonnet-5-5', plugins: argv.includes('--plugin-dir') ? [{name: 'video-platform'}] : []},
  {type: 'assistant', message: {content: [{type: 'text', text: answer}], usage}},
  {type: 'result', subtype: 'success', is_error: false, session_id: session, result: answer, total_cost_usd: 0.01,
    modelUsage: {[flag('--model') ?? 'claude-sonnet-5-5']: {inputTokens: 1200, outputTokens: 300, cacheReadInputTokens: 5000, cacheCreationInputTokens: 400, costUSD: 0.01}}},
];
for (const l of out) console.log(JSON.stringify(l));
