#!/usr/bin/env node
// Stands in for codex / agy in tests: logs its arguments and env flags to $FAKE_AGENT_LOG, then answers per $FAKE_AGENT:
// codex (a Codex reply with a pick), agy-denied (Antigravity blocked a command: empty reply), hang (prints nothing),
// plan-out (Codex's plan is used up; Antigravity answers).
import {appendFileSync, readFileSync} from 'node:fs';
const mode = process.env.FAKE_AGENT ?? 'codex';
if (process.env.FAKE_AGENT_LOG) appendFileSync(process.env.FAKE_AGENT_LOG, `${JSON.stringify({args: process.argv.slice(2), agentRun: process.env.VP_AGENT_RUN ?? null, stdin: !process.stdin.isTTY && process.stdin.readable})}\n`);
const say = (o) => console.log(JSON.stringify(o));
if (mode === 'hang') setInterval(() => {}, 1000);
else if (mode === 'plan-out' && process.argv.includes('--json')) {
  say({type: 'thread.started', thread_id: 'T-1'});
  say({type: 'turn.failed', error: {message: 'You’ve hit your usage limit. Try again at 7:00 PM.'}});
  process.exitCode = 1;
} else if (mode === 'plan-out') say({event: 'result', result: {conversation_id: 'A-1', status: 'SUCCESS', response: 'Going on.', usage: {}}});
else if (mode === 'agy-denied') process.stdout.write(readFileSync(new URL('./agy-1.6.1-denied.jsonl', import.meta.url), 'utf8'));
else {
  const ri = process.argv.indexOf('resume');
  say({type: 'thread.started', thread_id: ri >= 0 ? process.argv[ri + 1] : 'T-1'});
  say({type: 'item.completed', item: {type: 'command_execution', command: "/bin/zsh -lc 'ls videos'", exit_code: 0}});
  say({type: 'item.completed', item: {type: 'agent_message', text: 'Three topics.\n\n```pick\n{"step": "topic", "question": "Which topic?", "options": [{"id": "a", "title": "A"}, {"id": "b", "title": "B"}]}\n```'}});
  say({type: 'turn.completed', usage: {input_tokens: 1000, cached_input_tokens: 800, output_tokens: 100}});
}
