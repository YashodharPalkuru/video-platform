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
 *   otherwise         -> a short answer with a review pick card (3 options, b recommended)
 */
import {appendFileSync} from 'node:fs';

const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('9.9.9 (Fake Claude Code)'); process.exit(0); }
if (args[0] === '--help') { console.log('Usage: claude [options]\n  -p, --print\n  --model <model>'); process.exit(0); }
if (args[0] === 'auth') { console.log('Logged in. Login method: Claude Max subscription (fake)'); process.exit(0); }

const i = args.indexOf('-p');
const prompt = i >= 0 ? args[i + 1] ?? '' : '';
const rec = {at: new Date().toISOString(), args, prompt, apiKeyInEnv: !!process.env.ANTHROPIC_API_KEY, authTokenInEnv: !!process.env.ANTHROPIC_AUTH_TOKEN, cwd: process.cwd()};
if (process.env.FAKE_CLAUDE_LOG) appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify(rec) + '\n');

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
if (/FAIL/.test(prompt)) {
  out({type: 'result', subtype: 'error_during_execution', is_error: true, result: 'Fake failure', session_id: session, total_cost_usd: 0.01});
  process.exit(1);
}
// One-off drafts from the studio's onboarding (src/studio/onboard.ts).
const done = (result) => { out({type: 'result', subtype: 'success', is_error: false, result, session_id: session, total_cost_usd: 0.002}); process.exit(0); };
if (/^CHANNEL_DRAFT/.test(prompt)) done('Here it is.\n```json\n' + JSON.stringify({name: 'Machines Up Close', handle: '@machinesupclose', niche: 'how everyday machines work', level: 'curious adults, no engineering background', country: 'IN',
  instructions: '## Who it is for\nCurious adults.\n\n## How we explain\nStart from the real object.'}) + '\n```');
if (/^INSTRUCTIONS_DRAFT/.test(prompt)) done('```markdown\n## Who it is for\nRewritten from ' + (/<style_guide/.test(prompt) ? 'the style guides' : 'the brief') + '.\n```');
if (/^STYLE_GUIDE/.test(prompt)) done('```markdown\n## At a glance\nA fake study of the example.\n\n## Do this on our channel\n- Open on the object.\n```');
if (/RUNDRAFT/.test(prompt)) done('Building a draft for you.\n```run\n{"tool": "draft"}\n```');
const pick = {step: 'review', question: 'What should change?', options: [
  {id: 'a', title: 'Slower opening', body: 'Hold the first shot longer.'},
  {id: 'b', title: 'Approve as is', body: 'Ship it.', recommended: true, approve: true},
  {id: 'c', title: 'Bigger labels', body: 'Labels at 96 px.'},
]};
const answer = `Fake answer to: ${prompt.split('\n')[0].slice(0, 80)}\n\n\`\`\`pick\n${JSON.stringify(pick)}\n\`\`\``;
out({type: 'result', subtype: 'success', is_error: false, result: answer, session_id: session, total_cost_usd: 0.0123,
  usage: {input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 0, cache_creation_input_tokens: 0}, modelUsage: {'claude-fake-1': {inputTokens: 10, outputTokens: 20}}});
