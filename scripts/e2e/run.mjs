#!/usr/bin/env node
/**
 * Studio end to end, no model and no sign-in: a real `vp studio` server, a new video, Autopilot from Topic to the
 * draft render, with scripts/e2e/fake-agent.mjs standing in for the coding agent. vp steps (fact check, draft voice,
 * stills, render, check) run for real, so it needs espeak-ng and ffmpeg, and Chrome for Remotion.
 *
 *   node scripts/e2e/run.mjs                 # Claude Code path (default)
 *   node scripts/e2e/run.mjs --agent codex   # every step and check on the Codex adapter (lead stays Claude)
 *   node scripts/e2e/run.mjs --no-lead       # Autopilot without the video lead (plain reviews)
 *   node scripts/e2e/run.mjs --keep          # leave examples/_e2e-<agent>/ for a look
 *   node scripts/e2e/run.mjs --strict        # the platform's visual standard as is: the fake agent cannot fix the
 *                                            # test video's framing, so Autopilot must try its fixes and then BLOCK
 * The test video is tiny (2 scenes); without --strict the channel relaxes the pace and framing numbers so it can pass.
 *
 * Exit 0 = Autopilot reached its target (draft) and every language has a draft video; the agent calls are summed up.
 */
import {spawn, execFileSync} from 'node:child_process';
import {cpSync, existsSync, readFileSync, rmSync, writeFileSync, appendFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const argv = process.argv.slice(2);
const agent = argv.includes('--agent') ? argv[argv.indexOf('--agent') + 1] : 'claude';
const port = 4400 + Math.floor(Math.random() * 400);
const ch = join(root, 'examples', `_e2e-${agent}${argv.includes('--no-lead') ? '-nolead' : ''}${argv.includes('--strict') ? '-strict' : ''}`);
const minutes = Number(process.env.E2E_MINUTES ?? 20);
const fake = join(here, 'fake-agent.mjs');
const agentLog = join(ch, 'agent-calls.jsonl');
const strict = argv.includes('--strict');

rmSync(ch, {recursive: true, force: true});
cpSync(join(root, 'examples', 'minimal'), ch, {recursive: true, filter: (s) => !/\/(out|ledger|public\/voice)(\/|$)/.test(s)});
// Channel settings for the run: Autopilot on new videos, the agent under test, the lead on or off.
appendFileSync(join(ch, 'channel.yaml'), [
  '', '# e2e (scripts/e2e/run.mjs)',
  `autopilot: {startOnNewVideo: true, lead: ${argv.includes('--no-lead') ? 'false' : 'true'}}`,
  ...(strict ? [] : ['standard: {pace: {maxFrozenS: 6, maxBeatGapS: 6}, framing: {solid: null, focalBand: null}, maxEmptyPanel: null}']),
  ...(agent !== 'claude' ? [`models: {all: "${agent}:gpt-6.2-sol"}`] : []),
  '',
].join('\n'));
execFileSync('git', ['init', '-q'], {cwd: ch});
execFileSync('git', ['-c', 'user.email=e2e@local', '-c', 'user.name=e2e', 'add', '-A'], {cwd: ch});
execFileSync('git', ['-c', 'user.email=e2e@local', '-c', 'user.name=e2e', 'commit', '-qm', 'e2e channel'], {cwd: ch});

const env = {...process.env, STUDIO_CLAUDE_BIN: fake, STUDIO_CODEX_BIN: fake, E2E_AGENT_LOG: agentLog, STUDIO_CLAUDE_MODEL: ''};
const server = spawn(process.execPath, [join(root, 'cli', 'vp.mjs'), 'studio', '--workspace', ch, '--port', String(port)], {env, stdio: ['ignore', 'pipe', 'pipe']});
let serverOut = '';
server.stdout.on('data', (b) => { serverOut += b; });
server.stderr.on('data', (b) => { serverOut += b; });
const base = `http://127.0.0.1:${port}/api`;
const call = async (path, body) => {
  const r = await fetch(`${base}${path}`, body ? {method: 'POST', headers: {'content-type': 'application/json', 'x-vp-studio': '1'}, body: JSON.stringify(body)} : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${path}: ${r.status} ${j.error ?? JSON.stringify(j)}`);
  return j;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stop = (code, msg) => { if (msg) console.log(msg); server.kill('SIGTERM'); if (!argv.includes('--keep') && code === 0) rmSync(ch, {recursive: true, force: true}); process.exit(code); };

for (let i = 0; ; i++) { try { await call('/setup'); break; } catch { if (i > 60) stop(1, `studio did not start:\n${serverOut}`); await sleep(500); } }
const id = ch.split('/').at(-1);
// Both of the example channel's languages: the run covers Localize and the second voice lane (a new video defaults to the base language only).
const made = await call(`/channels/${id}/videos`, {title: 'E2E demo', languages: ['en', 'es']});
console.log(`studio :${port} · channel ${id} · video ${made.slug} · agent ${agent} · autopilot ${made.autopilot}`);
if (!made.autopilot) stop(1, 'Autopilot did not start (is the fake agent seen as signed in?)');

const t0 = Date.now();
let last = '', v;
while (Date.now() - t0 < minutes * 60000) {
  await sleep(2500);
  v = await call(`/channels/${id}/videos/${made.slug}`);
  const a = v.autopilot;
  const line = `${a?.status} · ${a?.message}`;
  if (line !== last) { console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${line}`); last = line; }
  if (a && a.status !== 'running') break;
}
const a = v?.autopilot;
// The studio chat (its own Claude session, not queued): one question, answered through the same agent layer.
let chatOk = false;
try {
  await call(`/channels/${id}/videos/${made.slug}/chat`, {text: 'Where is this video now?'});
  for (let i = 0; i < 40 && !chatOk; i++) { await sleep(500); const c = await call(`/channels/${id}/videos/${made.slug}/chat`); const m = c.messages?.at(-1); if (m?.status === 'failed') break; chatOk = m?.role === 'claude' && m.status === 'done'; }
} catch (e) { console.log(`chat: ${e.message}`); }
console.log(`${chatOk ? '✓' : '✗'} studio chat answered`);
const calls = existsSync(agentLog) ? readFileSync(agentLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
const runs = calls.filter((c) => c.args.includes('-p') || c.args[0] === 'exec');
const byAgent = runs.reduce((m, c) => ({...m, [c.agent]: (m[c.agent] ?? 0) + 1}), {});
// How the runs were started: workers get the platform skills (Claude: --plugin-dir; others: SKILL.md path in the
// prompt), the lead's first run fixes its session id and later ones resume it.
const workers = runs.filter((c) => /^Run the "/.test(c.first));
const leadRuns = runs.filter((c) => /video lead/.test(c.first));
// The Watch gate (vp watch-gate) runs its blind reviewers itself, read-only, one per clip and panel seat.
const watchRuns = runs.filter((c) => /^You are reviewing the MOTION/.test(c.first));
const wiring = [
  ['workers ran', workers.length >= 6],
  ['Claude workers load the platform plugin', workers.filter((c) => c.agent === 'claude').every((c) => c.args.includes('--plugin-dir'))],
  ['other agents run sandboxed', workers.filter((c) => c.agent !== 'claude').every((c) => c.args.includes('-s'))],
  ['Watch gate: blind reviewers ran, read-only', strict || (watchRuns.length >= 1 && watchRuns.every((c) => c.agent !== 'claude' || c.args[c.args.indexOf('--permission-mode') + 1] === 'default'))],
  ['lead: first run sets its session, later runs resume', argv.includes('--no-lead') || (leadRuns[0]?.args.includes('--session-id') && leadRuns.slice(1).every((c) => c.args.includes('--resume')))],
];
for (const [what, good] of wiring) console.log(`${good ? '✓' : '✗'} ${what}`);
const langs = ['en', 'es'];
const drafts = langs.map((l) => join(ch, 'out', made.slug, l, `${made.slug}-${l}-draft.mp4`));
console.log(`agent runs: ${JSON.stringify(byAgent)} · decisions: ${a?.decisions?.length ?? 0}`);
for (const d of drafts) console.log(`${existsSync(d) ? '✓' : '✗'} ${d.slice(root.length + 1)}`);
const ledger = join(ch, 'ledger', 'costs.jsonl');
if (existsSync(ledger)) {
  const lines = readFileSync(ledger, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((e) => e.kind === 'claude' || e.kind === 'agent');
  console.log(`ledger agent lines: ${lines.length} (${[...new Set(lines.map((e) => e.provider))].join(', ')})`);
}
// Strict: the gate must stop it, after the fixes it is allowed (autopilot.maxFixes), with the standard's reason.
const ok = chatOk && wiring.every(([, g]) => g) && (strict ? a?.status === 'blocked' && /standard|covers|still/.test(a.message ?? '') : a?.status === 'done' && drafts.every(existsSync));
if (!ok || strict) {
  console.log('\nAutopilot log (last 15):');
  for (const d of (a?.decisions ?? []).slice(-15)) console.log(`  ${d.at?.slice(11, 19)} ${d.step ?? ''} ${d.kind ?? ''} ${d.text ?? d.reason ?? JSON.stringify(d)}`.slice(0, 300));
  const failed = (v?.runs ?? []).filter((r) => r.status === 'failed').slice(0, 3);
  for (const r of failed) console.log(`\nfailed run ${r.label}:\n  ${r.log.slice(-30).join('\n  ')}`);
}
writeFileSync(join(ch, 'e2e-result.json'), JSON.stringify({ok, agent, autopilot: a, byAgent}, null, 1));
stop(ok ? 0 : 1, ok ? `\nPASS: Autopilot ${a.status} on ${agent}${strict ? ' (blocked by the visual standard, as expected)' : `, drafts for ${langs.join(', ')}`}` : `\nFAIL: Autopilot ${a?.status ?? 'missing'}: ${a?.message ?? ''} (kept ${ch.slice(root.length + 1)})`);
