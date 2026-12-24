#!/usr/bin/env node
/**
 * A stand-in for the `claude` CLI, so the studio's chat can be tested without spending the owner's plan quota.
 * The studio finds it through STUDIO_CLAUDE_BIN. It answers `--version`, `--help`, `auth status --text`, and a
 * `-p <prompt>` run with Claude Code's stream-json lines. Each run is appended to $FAKE_CLAUDE_LOG (JSON lines:
 * args, prompt, whether ANTHROPIC_API_KEY reached the child, cwd).
 *
 * The prompt steers the answer:
 *   contains "SLOW"   -> waits 20 s before answering (to test busy / stop)
 *   contains "FAIL"   -> answers with an error result
 *   contains "RUNDRAFT" -> hands a draft build to the studio (a run block)
 *   an auditor's brief (--output-format text) -> a plain report with a scores block (round 1 scores 6, later rounds 8)
 *   "Read every report" (an audit round ended) -> fixes, then a run block build
 *   "Choose how to make one" (vp explainer fit) -> a suggestion in JSON
 *   otherwise         -> a short answer with a review pick card (3 options, b recommended)
 */
import {appendFileSync} from 'node:fs';

const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('9.9.9 (Fake Claude Code)'); process.exit(0); }
if (args[0] === '--help') { console.log('Usage: claude [options]\n  -p, --print\n  --model <model>'); process.exit(0); }
if (args[0] === 'auth') { console.log('Logged in. Login method: Claude Max subscription (fake)'); process.exit(0); }

// The studio's chat sends messages on stdin (--input-format stream-json): the first is the prompt, later ones are the
// owner's additions while it works. Additions that arrive during the work are echoed (replayed) and answered in the same
// result; ones after a result get a turn of their own. Other runs pass the prompt after -p.
const stdinMode = args.includes('--input-format');
const inbox = [];
let inboxWake = () => {}, stdinEnded = false;
if (stdinMode) {
  let buf = '';
  process.stdin.on('data', (b) => { buf += b; const ls = buf.split('\n'); buf = ls.pop(); for (const l of ls) if (l.trim()) { inbox.push(JSON.parse(l)); inboxWake(); } });
  process.stdin.on('end', () => { stdinEnded = true; inboxWake(); });
}
const nextMessage = () => new Promise((r) => { const go = () => { if (inbox.length) { inboxWake = () => {}; r(inbox.shift()); } else if (stdinEnded) { inboxWake = () => {}; r(null); } else inboxWake = go; }; go(); });
const i = args.indexOf('-p');
const first = stdinMode ? await nextMessage() : null;
const prompt = stdinMode ? String(first?.message?.content ?? '') : i >= 0 ? args[i + 1] ?? '' : '';
const rec = {at: new Date().toISOString(), args, prompt, apiKeyInEnv: !!process.env.ANTHROPIC_API_KEY, authTokenInEnv: !!process.env.ANTHROPIC_AUTH_TOKEN, cwd: process.cwd()};
if (process.env.FAKE_CLAUDE_LOG) appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify(rec) + '\n');

if (args.includes('--output-format') && args[args.indexOf('--output-format') + 1] === 'text' && /auditing a/.test(prompt)) {
  const n = /This is round [2-9]/.test(prompt) ? 8 : 6;
  console.log(`Verdict: fine.\n\n| time | issue | severity | fix |\n|---|---|---|---|\n| 3 | label overlaps the blade | high | move the label up |\n\n\`\`\`scores\n{"legibility": ${n}, "overall": ${n}}\n\`\`\``);
  process.exit(0);
}
const resume = args.indexOf('--resume');
const session = resume >= 0 ? args[resume + 1] : 'fake-session-0001';
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let stopped = false;
process.on('SIGINT', () => { stopped = true; process.exit(130); });
process.on('SIGTERM', () => { stopped = true; process.exit(143); });

out({type: 'system', subtype: 'init', session_id: session, model: 'claude-fake-1'});
out({type: 'assistant', parent_tool_use_id: null, message: {content: [{type: 'tool_use', name: 'Bash', input: {command: 'node vp.mjs --channel . explainer status x'}}]}});
out({type: 'assistant', parent_tool_use_id: null, message: {content: [{type: 'tool_use', name: 'Bash', input: {command: 'python3 tools/place_photos.py --all'}}]}});
await sleep(/SLOW/.test(prompt) ? 20000 : 300);
if (stopped) process.exit(130);
// Additions that came in while "working": taken into this answer.
const also = [];
while (inbox.length) { const m = inbox.shift(); out({type: 'user', isReplay: true, uuid: m.uuid, message: m.message}); also.push(String(m.message.content)); }
const alsoText = also.map((t) => `\n\nAlso: ${t}`).join('');
// After a result: wait for more on stdin (each gets its own turn) until stdin closes.
const after = async () => {
  if (!stdinMode) process.exit(0);
  for (let m; (m = await nextMessage());) {
    out({type: 'user', isReplay: true, uuid: m.uuid, message: m.message});
    out({type: 'result', subtype: 'success', is_error: false, result: `Later turn: ${m.message.content}`, session_id: session, total_cost_usd: 0.001});
  }
  process.exit(0);
};
if (/FAIL/.test(prompt)) {
  out({type: 'result', subtype: 'error_during_execution', is_error: true, result: 'Fake failure', session_id: session, total_cost_usd: 0.01});
  process.exit(1);
}
// One-off drafts from the studio's onboarding (src/studio/onboard.ts).
const done = async (result) => { out({type: 'result', subtype: 'success', is_error: false, result, session_id: session, total_cost_usd: 0.002}); await after(); };
if (/^CHANNEL_DRAFT/.test(prompt)) await done('Here it is.\n```json\n' + JSON.stringify({name: 'Machines Up Close', handle: '@machinesupclose', niche: 'how everyday machines work', level: 'curious adults, no engineering background', country: 'IN',
  instructions: '## Who it is for\nCurious adults.\n\n## How we explain\nStart from the real object.'}) + '\n```');
if (/^INSTRUCTIONS_DRAFT/.test(prompt)) await done('```markdown\n## Who it is for\nRewritten from ' + (/<style_guide/.test(prompt) ? 'the style guides' : 'the brief') + '.\n```');
if (/^VIDEO_NAME/.test(prompt)) { const m = /first message: """([\s\S]*?)"""/.exec(prompt)?.[1].replace(/\s+/g, ' ').trim() ?? 'x'; await done(JSON.stringify({title: `Named: ${m}`, slug: `named ${m}`})); }
if (/^STYLE_GUIDE/.test(prompt)) await done('```markdown\n## At a glance\nA fake study of the example.\n\n## Do this on our channel\n- Open on the object.\n```');
if (/^Choose how to make one/.test(prompt)) await done(JSON.stringify({template: {id: 'big-question', why: 'It asks one question and builds up to the answer.'}, format: {id: 'explainer', why: 'One idea, explained step by step.'}, style: {id: 'line-art', why: 'Clean drawings show how the parts push on each other.'}, host: {id: 'voice-only', why: 'The drawings carry it; nobody has to be on screen.'}, guests: [{id: 'chart-story', why: 'The one moment with numbers.'}], more: {templates: [{id: 'napkin-engineer', why: 'The dam can grow one part at a time.'}, {id: 'case-file', why: 'A dam that failed is a case to solve.'}], formats: [{id: 'build-it-up', why: 'Start with a wall of mud and fix what breaks.'}], styles: [{id: 'blueprint-cutaway', why: 'It cuts the wall open to show the inside.'}]}, open: /ideas for/.test(prompt.match(/<topic>([\s\S]*?)<\/topic>/)?.[1] ?? '')}));
if (/Read every report/.test(prompt)) await done('Moving the label up in shot 3.\n```run\n{"tool": "build"}\n```');
if (/RUNDRAFT/.test(prompt)) await done('Building a draft for you.\n```run\n{"tool": "draft"}\n```');
const pick = {step: 'review', question: 'What should change?', options: [
  {id: 'a', title: 'Slower opening', body: 'Hold the first shot longer.'},
  {id: 'b', title: 'Approve as is', body: 'Ship it.', recommended: true, approve: true},
  {id: 'c', title: 'Bigger labels', body: 'Labels at 96 px.'},
]};
const answer = `Fake answer to: ${prompt.split('\n')[0].slice(0, 80)}${alsoText}\n\n\`\`\`pick\n${JSON.stringify(pick)}\n\`\`\``;
out({type: 'result', subtype: 'success', is_error: false, result: answer, session_id: session, total_cost_usd: 0.0123,
  usage: {input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 0, cache_creation_input_tokens: 0}, modelUsage: {'claude-fake-1': {inputTokens: 10, outputTokens: 20}}});
await after();
