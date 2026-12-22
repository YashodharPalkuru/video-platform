import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {adapter, parseModelRef, priceFor, skillByPath, tokensUsd} from '../src/agents';
import {codexArgs} from '../src/agents/codex';
import {AGY_ALLOW, agyArgs, agyTokens, geminiArgs} from '../src/agents/google';
import {runModel, Models} from '../src/models/config';
import {claudeArgs} from '../src/studio/claude';
import {agentEntry, isAgentRun, resolvePricing, spendSoFar, summarize, type CostEntry} from '../src/ledger';

const fx = (f: string) => readFileSync(fileURLToPath(new URL(`./fixtures/agents/${f}`, import.meta.url)), 'utf8').trim().split('\n');
const run = {prompt: 'P', addDirs: ['/plat', '/design'], model: 'm1'};

test('model values pick the agent: plain = Claude, agent:model = that CLI', () => {
  assert.deepEqual(parseModelRef('opus'), {agent: 'claude', model: 'opus'});
  assert.deepEqual(parseModelRef('codex:gpt-6.2-sol'), {agent: 'codex', model: 'gpt-6.2-sol'});
  assert.deepEqual(parseModelRef('agy:default'), {agent: 'agy'});
  assert.deepEqual(parseModelRef(undefined), {agent: 'claude'});
  assert.throws(() => parseModelRef('llama:x'), /unknown agent/);
  assert.ok(Models.safeParse({steps: {research: 'codex:gpt-6.2-sol'}, review: 'gemini:gemini-3.8-flash'}).success);
  assert.ok(Models.safeParse({lead: 'codex:gpt-6.2-sol'}).success, 'the lead may be any agent');
  assert.deepEqual(parseModelRef('codex'), {agent: 'codex'}, 'a bare agent name = its own default model');
  assert.deepEqual(parseModelRef('account'), {agent: 'claude'});
  const m = Models.parse({all: 'codex:gpt-6.2-sol'});
  assert.deepEqual(runModel(m, {kind: 'step', step: 'script'}), {agent: 'codex', model: 'gpt-6.2-sol'});
  assert.deepEqual(runModel(m, {kind: 'lead'}), {agent: 'codex', model: 'gpt-6.2-sol'}, 'the lead may run on any agent');
  assert.deepEqual(runModel(Models.parse({}), {kind: 'step', step: 'script'}), {agent: 'claude', model: 'opus'});
});

test('codex exec: sandbox by role, flags before resume, prompt last, key stripped', () => {
  assert.deepEqual(codexArgs({...run}), ['exec', '--json', '--skip-git-repo-check', '-s', 'workspace-write', '-c', 'approval_policy="never"', '-m', 'm1', '--add-dir', '/plat', '--add-dir', '/design', 'P']);
  const ro = codexArgs({...run, readOnly: true, resume: 'T1', isolate: true, web: true});
  assert.deepEqual(ro.slice(3, 5), ['-s', 'read-only']);
  assert.ok(!ro.includes('--add-dir'), 'a read-only check gets no writable roots');
  assert.ok(ro.includes('--ignore-user-config') && ro.includes('web_search="live"'));
  assert.deepEqual(ro.slice(-3), ['resume', 'T1', 'P']);
  const env = adapter('codex').env({OPENAI_API_KEY: 'k', CODEX_API_KEY: 'k', PATH: '/bin'});
  assert.deepEqual(env, {PATH: '/bin'});
  assert.equal(adapter('codex').env({OPENAI_API_KEY: 'k', STUDIO_CODEX_API_KEY: '1'}).OPENAI_API_KEY, 'k');
});

test('codex stream: thread id, tool lines, final message, tokens with cache split out', () => {
  const p = adapter('codex').parser();
  const ev = fx('codex-run.jsonl').map(p);
  assert.equal(ev[0].session, '0199a213-81c0-7800-8aa1-bbab2a035a53');
  assert.match(ev[3].log!, /^→ Bash /);
  assert.equal(ev[4].log, '→ Edit videos/demo/research.md');
  const last = ev.at(-1)!;
  assert.equal(last.result, 'Wrote research.md with 12 sourced claims.');
  assert.deepEqual(last.tokens, {input: 20000, cacheRead: 100000, cacheWrite: 0, output: 4000});
  assert.equal(p('{"type":"turn.failed","error":{"message":"usage limit"}}').error, true);
});

test('gemini stream (real 0.73 output): session, model, error result', () => {
  const p = adapter('gemini').parser();
  const ev = fx('gemini-error.jsonl').map(p);
  assert.equal(ev[0].session, '5e88437c-45a5-41e8-82f0-fadab30bdbea');
  assert.equal(ev[0].model, 'gemini-3.8-flash');
  assert.equal(ev[2].error, true);
  assert.match(ev[2].log!, /API key not valid/);
  const ok = adapter('gemini').parser();
  ok('{"type":"message","role":"assistant","content":"Done ","delta":true}');
  ok('{"type":"tool_use","tool_name":"write_file","tool_id":"1","parameters":{"file_path":"a.md"}}');
  const r = ok('{"type":"result","status":"success","stats":{"total_tokens":1100,"input_tokens":1000,"output_tokens":100,"cached":800,"input":200,"models":{"gemini-3.8-flash":{}}}}');
  assert.deepEqual(r.tokens, {input: 200, cacheRead: 800, cacheWrite: 0, output: 100});
  assert.equal(r.error, false);
  assert.deepEqual(geminiArgs({...run, readOnly: true}), ['-p', 'P', '-o', 'stream-json', '--skip-trust', '--approval-mode', 'plan', '-m', 'm1', '--include-directories', '/plat,/design']);
});

const allow = ['--settings', JSON.stringify({permissions: {allow: AGY_ALLOW}})];
test('antigravity: plan mode for checks, conversation resume, allow rules per run', () => {
  assert.deepEqual(agyArgs({...run, readOnly: true, resume: 'C1'}), ['-p', 'P', '--output-format', 'stream-json', '--mode', 'plan', '--model', 'm1', '--add-dir', '/plat', '--add-dir', '/design', '--conversation', 'C1', ...allow]);
  assert.ok(agyArgs(run).includes('accept-edits'));
  const rule = (c: string) => AGY_ALLOW.some((a) => { const m = /^command\(regex:(.*)\)$/.exec(a); return m && new RegExp(m[1]).test(c); });
  assert.ok(rule("node -e 'const a = 1;\nconsole.log(a)'") && !rule('node other.mjs') && !rule('rm -rf x'));
  assert.ok(AGY_ALLOW.includes('command(echo)'), 'combined commands with echo pass (21 Dec check: one was blocked)');
});

test('antigravity: older flat events still read', () => {
  const p = adapter('agy').parser();
  assert.deepEqual(p('{"event":"step_update","conversation_id":"C9","state":"ACTIVE","text_delta":"Hello "}'), {session: 'C9'});
  assert.equal(p('{"event":"step_update","conversation_id":"C9","state":"DONE","text_delta":"world"}').log, 'Hello world');
  const r = p('{"event":"result","conversation_id":"C9","status":"success","response":"ok","usage":{"input_tokens":500,"output_tokens":50,"thinking_tokens":10,"cache_read_tokens":300,"total_tokens":860}}');
  assert.deepEqual([r.session, r.result, r.error], ['C9', 'ok', false]);
  assert.deepEqual(r.tokens, {input: 500, cacheRead: 300, cacheWrite: 0, output: 60});
  // total smaller than the parts: input_tokens already holds the cached part
  assert.equal(agyTokens({input_tokens: 500, output_tokens: 50, cache_read_tokens: 300, total_tokens: 550}).input, 200);
});

test('antigravity 1.6.1 (nested events, recorded on the Mac): reply, session, tools, own tokens', () => {
  const p = adapter('agy').parser();
  const ev = fx('agy-1.6.1-resume.jsonl').map((l) => p(l));
  assert.ok(ev.every((e) => !e.session || e.session === '2358633a'), 'one conversation');
  assert.equal(ev[0].session, '2358633a');
  const logs = ev.flatMap((e) => e.log?.split('\n') ?? []);
  assert.ok(logs.includes('→ Write videos/lead-check/facts.md'), 'tool names in the studio\'s words, path from parameters');
  assert.ok(logs.includes('→ Bash node vp.mjs --channel . explainer status lead-check'), 'command from CommandLine');
  const r = ev.at(-1)!;
  assert.equal(r.error, false);
  assert.match(r.result!, /```pick/);
  assert.deepEqual(r.tokens, {input: 49905, cacheRead: 0, cacheWrite: 0, output: 900}, 'this run\'s steps, not the conversation total');
});

test('antigravity 1.6.1: a blocked command gives an empty reply, read as a failure with the reason', () => {
  const p = adapter('agy').parser();
  const ev = fx('agy-1.6.1-denied.jsonl').map((l) => p(l));
  assert.ok(ev.some((e) => /✗ Bash: permission check failed/.test(e.log ?? '')), 'the ERROR step is shown');
  const r = ev.at(-1)!;
  assert.equal(r.error, true);
  assert.match(r.log!, /needed permission for Bash/);
});

test('claude: isolate drops user settings and config MCP servers', () => {
  const a = claudeArgs({prompt: 'P', addDirs: [], promptsFlag: false, isolate: true});
  assert.deepEqual(a.slice(-3), ['--setting-sources', 'project,local', '--strict-mcp-config']);
  assert.ok(!claudeArgs({prompt: 'P', addDirs: [], promptsFlag: false}).includes('--strict-mcp-config'));
});

test('skills reach other agents by path; Claude keeps the plugin', () => {
  assert.match(skillByPath('/ws/video-platform', 'video-research'), /\/ws\/video-platform\/skills\/video-research\/SKILL\.md/);
  assert.equal(adapter('claude').skills, 'plugin');
  assert.equal(adapter('codex').skills, 'path');
});

test('prices: per model, unknown = unpriced, channel can add', () => {
  assert.equal(tokensUsd({input: 1e6, output: 1e6, cacheRead: 1e6, cacheWrite: 0}, priceFor('gpt-6.2-sol')), 12.1);
  assert.equal(priceFor('gemini-3.8-flash')?.input, 0.75);
  assert.equal(priceFor('gemini-3.5-flash-lite')?.input, 0.3);
  assert.equal(priceFor('mystery'), undefined);
  assert.equal(priceFor('mystery', {mystery: {input: 1, cachedInput: 0, output: 2}})?.output, 2);
});

test('ledger: agent runs are API-equivalent like Claude, grouped by provider, never money', () => {
  const pricing = resolvePricing();
  const e = agentEntry({at: '2026-12-13T07:00:00Z', agent: 'codex', slug: 'v', step: 'research', model: 'gpt-6.2-sol', tokens: {input: 10, output: 5, cacheRead: 0, cacheWrite: 0}, usd: 0.5, job: 'j'});
  assert.deepEqual([e.provider, e.kind, e.apiEquivalentUsd], ['codex', 'agent', 0.5]);
  const claude: CostEntry = {at: '2026-12-13T07:00:00Z', provider: 'claude', kind: 'claude', slug: 'v', apiEquivalentUsd: 1, tokens: {input: 1, output: 1, cacheRead: 0, cacheWrite: 0}};
  assert.ok(isAgentRun(e) && isAgentRun(claude));
  const r = summarize([e, claude], pricing, ['provider'], {kind: 'agents'});
  assert.equal(r.total.claudeRuns, 2);
  assert.equal(r.total.claudeUsd, 1.5);
  assert.equal(r.total.usd, 0);
  assert.equal(spendSoFar([e, claude], 'v', pricing, new Date('2026-12-13')).monthUsd, 0);
});

test('executor: a Codex run uses its binary, logs readable lines, writes a priced agent line', {skip: process.platform === 'win32' ? 'the fake codex is a POSIX shell script' : false}, async () => {
  const {mkdtempSync, writeFileSync, chmodSync} = await import('node:fs');
  const {tmpdir} = await import('node:os');
  const {join} = await import('node:path');
  const {createExecutor} = await import('../cli/queue-exec');
  const dir = mkdtempSync(join(tmpdir(), 'cx-'));
  const out = join(dir, 'out.jsonl');
  writeFileSync(out, fx('codex-run.jsonl').join('\n') + '\n');
  const bin = join(dir, 'codex');
  writeFileSync(bin, `#!/bin/sh\necho "$@" > '${join(dir, 'argv')}'\ncat '${out}'\n`);
  chmodSync(bin, 0o755);
  const ledger = join(dir, 'ledger.jsonl');
  const exec = createExecutor({claudeBin: '/nonexistent', agentBin: () => bin, ledgerFile: () => ledger});
  const job = {id: 'v.research', slug: 'v', step: 'research', kind: 'claude' as const, agent: 'codex' as const, args: codexArgs({prompt: 'P', addDirs: [], model: 'gpt-6.2-sol'}), after: [], slot: 'claude'};
  const r = await exec(job, {root: dir, log: join(dir, 'log'), env: {}, confirmPaid: false} as never).done;
  assert.equal(r.code, 0);
  assert.equal(r.meta?.session, '0199a213-81c0-7800-8aa1-bbab2a035a53');
  assert.equal(r.meta?.result, 'Wrote research.md with 12 sourced claims.');
  assert.equal((r.meta as {agent?: string}).agent, 'codex');
  // 20k input x $2 + 100k cached x $0.10 + 4k output x $10, per 1M
  assert.ok(Math.abs((r.meta?.costUsd ?? 0) - 0.09) < 1e-9);
  const line = JSON.parse(readFileSync(ledger, 'utf8').trim());
  assert.deepEqual([line.provider, line.kind, line.model, line.scene], ['codex', 'agent', 'gpt-6.2-sol', 'research']);
  await new Promise((res) => setTimeout(res, 100)); // the log stream flushes after exit
  assert.match(readFileSync(join(dir, 'log'), 'utf8'), /→ Edit videos\/demo\/research\.md/);
});

