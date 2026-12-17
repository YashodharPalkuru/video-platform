/**
 * The start page's setup, served by the launcher (cli/studio-launcher.ts) on the studio's address, on this computer
 * only: which workspace the studio opens (add a folder, switch), channel repos cloned from GitHub, and the programs the
 * studio needs, each with an Install button. One job at a time; the page polls it.
 *   GET  /__launcher/setup        this page
 *   GET  /__launcher/state        {workspaces, current, checks, job, running}
 *   GET  /__launcher/repos        your GitHub repos (gh)
 *   POST /__launcher/workspace    {dir}: add (made if missing) and open it next
 *   POST /__launcher/clone        {repo: "owner/name"}: into the current workspace, listed in workspace.yaml, npm install
 *   POST /__launcher/install      {id}: one of the setup checks' install commands
 *   POST /__launcher/tailscale    {do: get | open | on | off}: the App Store page, the app (to sign in), the service in
 *                                 Tailscale mode published with tailscale serve (on), or back to Wi-Fi mode (off)
 *   POST /__launcher/remove       {dir}: off the list (files stay)
 *   POST /__launcher/awake        {on}: keep this computer awake while on power
 *   POST /__launcher/check-update the platform's new commits;  POST /__launcher/update: pull, npm install, restart
 *   POST /__launcher/pick         this computer's own folder picker (Finder; zenity on Linux): {dir} or {cancelled}
 */
import {spawn, spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {claudeStatus, machineChecks} from '../src/studio/setup';
import {installSteps, linkTools, localState, toolsEnv} from '../src/studio/localtools';
import {hostOs, INSTALL} from '../src/host/os';
import {addWorkspace, readConfig, registerChannel, removeWorkspace, setKeepAwake, summarize} from '../src/studio/workspaces';
import {dirname} from 'node:path';
import {SERVICE_LABEL} from '../src/studio/service';
import {userInfo} from 'node:os';
import {tailscaleInfo} from '../src/host/remote';
import {renderSVG} from 'uqr';
import {serviceState} from '../src/studio/service';

export type SetupJob = {label: string; status: 'running' | 'done' | 'failed'; log: string[]};
let job: SetupJob | null = null;

const INSTALLABLE = ['ffmpeg', 'python', 'claude', 'git', 'node'] as const;

const runJob = (label: string, steps: {cmd: string; args: string[]; cwd?: string; env?: NodeJS.ProcessEnv; label?: string}[], after?: () => void) => {
  if (job?.status === 'running') throw new Error(`wait: ${job.label} is running`);
  const j: SetupJob = {label, status: 'running', log: []};
  job = j;
  const add = (s: string) => { j.log.push(...s.split(/\r?\n/).filter((l) => l.trim())); if (j.log.length > 400) j.log.splice(0, j.log.length - 400); };
  const next = (i: number) => {
    if (i >= steps.length) { try { after?.(); j.status = 'done'; } catch (e) { add((e as Error).message); j.status = 'failed'; } return; }
    const s = steps[i];
    add(s.label ? `▸ ${s.label}` : `$ ${[s.cmd, ...s.args].join(' ')}`);
    const c = spawn(s.cmd, s.args, {cwd: s.cwd, env: {...process.env, ...s.env, NONINTERACTIVE: '1', HOMEBREW_NO_AUTO_UPDATE: '1'}, stdio: ['ignore', 'pipe', 'pipe']});
    c.stdout.on('data', (d) => add(String(d))); c.stderr.on('data', (d) => add(String(d)));
    c.on('error', (e) => { add(e.message); j.status = 'failed'; });
    c.on('exit', (code) => { if (code === 0) next(i + 1); else { add(`exit ${code}`); j.status = 'failed'; } });
  };
  next(0);
};

const ghOk = () => spawnSync('gh', ['auth', 'status'], {encoding: 'utf8'}).status === 0;

/** Tailscale's "turn on HTTPS for your tailnet" link, from the last publish that needed it. */
let enableLink: string | undefined;
/** The launcher's own details, for switching the service's mode. */
type Ctx = {node: string; vp: string; port: number; applyAwake?: () => void};
let ctx: Ctx | null = null;
export const setupContext = (c: Ctx) => { ctx = c; };
/** The platform checkout the studio runs from (a git clone: Update pulls it). */
const platformDir = () => (ctx ? dirname(dirname(ctx.vp)) : undefined);
const git = (dir: string, ...a: string[]) => spawnSync('git', ['-C', dir, ...a], {encoding: 'utf8', timeout: 30000});
const platformState = () => {
  const dir = platformDir();
  if (!dir || !existsSync(join(dir, '.git'))) return {dir, git: false};
  const head = git(dir, 'log', '-1', '--format=%h|%cI|%s').stdout.trim().split('|');
  const branch = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim();
  const dirty = git(dir, 'status', '--porcelain', '--untracked-files=no').stdout.trim().length > 0;
  return {dir, git: true, version: head[0], date: head[1], subject: head[2], branch, dirty};
};
/** On power, this computer is kept from sleeping (caffeinate -s), so phones reach the studio; on battery it sleeps. */
export const awakeState = () => {
  if (hostOs() !== 'darwin') return {supported: false};
  const batt = spawnSync('pmset', ['-g', 'batt'], {encoding: 'utf8'}).stdout ?? '';
  return {supported: true, on: readConfig().keepAwake !== false, power: /AC Power/.test(batt) ? 'ac' : /Battery Power/.test(batt) ? 'battery' : 'unknown'};
};

/** Tailscale on this computer: installed, signed in, and the studio's https address on your tailnet if published. */
export const tailscaleState = (port: number) => {
  const installed = existsSync('/Applications/Tailscale.app') || spawnSync('tailscale', ['version']).status === 0;
  const ts = installed ? tailscaleInfo(port) : null;
  const svc = serviceState();
  const url = ts?.served;
  // Which account and sign-in the other devices must use: the same as this computer's (from Tailscale's own status).
  let via: string | undefined;
  if (ts) { try { const s = JSON.parse(spawnSync(ts.bin, ['status', '--json'], {encoding: 'utf8', timeout: 8000}).stdout); const pic = String(s?.User?.[String(s?.Self?.UserID)]?.ProfilePicURL ?? ''); via = /googleusercontent/.test(pic) ? 'Google' : /githubusercontent|github\.com/.test(pic) ? 'GitHub' : /apple/.test(pic) ? 'Apple' : /microsoft|live\.com/.test(pic) ? 'Microsoft' : undefined; } catch { /* unknown */ } }
  // The QR opens the hosted setup page with the address in its #fragment (never sent to a server): the phone keeps it.
  const link = url ? `${process.env.VP_STUDIO_SETUP_URL ?? 'https://yashodharpalkuru.github.io/studio-setup/'}#${new URLSearchParams({studio: url, ...(ts?.owner ? {account: ts.owner} : {}), ...(via ? {via} : {})})}` : undefined;
  return {getQr: ts?.online ? undefined : renderSVG('https://tailscale.com/download', {border: 2, pixelSize: 4}), installed, signedIn: !!ts?.online, host: ts?.host, owner: ts?.owner, via, url, link, qr: link ? renderSVG(link, {border: 2, pixelSize: 5}) : undefined,
    on: !!svc.spec?.remote, service: svc.installed, os: hostOs(), enable: ts?.served ? undefined : enableLink};
};

export const setupState = (running: boolean) => {
  const c = readConfig();
  const env = c.current ? toolsEnv(c.current) : process.env;
  const st = claudeStatus(c.current, env);
  const checks = machineChecks(st, env).filter((k) => k.id !== 'packages-token' && k.id !== 'voice' && k.id !== 'claude-login')
    .map((k) => ({...k, install: !k.ok && (INSTALLABLE as readonly string[]).includes(k.id) && hostOs() !== 'win32' && !(k.id === 'node')}));
  return {current: c.current, workspaces: c.workspaces.map(summarize), checks, job, local: c.current ? localState(c.current) : null, running, platform: platformState(), awake: awakeState(), tailscale: ctx ? tailscaleState(ctx.port) : null, gh: ghOk(), brew: hostOs() !== 'darwin' || spawnSync('brew', ['--version']).status === 0};
};

/** The computer's own folder picker: a browser page cannot see paths, but the launcher runs here. Never blocks the
    launcher (the picker waits for the owner), one at a time. */
let picking = false;
export const pickFolder = (os = hostOs()) => new Promise<{dir?: string; cancelled?: boolean}>((ok, fail) => {
  if (picking) return fail(new Error('the folder picker is already open on this computer'));
  const cmd = os === 'darwin'
    ? ['osascript', ['-e', 'POSIX path of (choose folder with prompt "Choose a folder for the studio workspace (an empty one is fine)" default location (path to home folder))']]
    : os === 'linux' ? ['zenity', ['--file-selection', '--directory', '--title=Choose a folder for the studio workspace']] : null;
  if (!cmd) return fail(new Error('type the folder path instead'));
  picking = true;
  const c = spawn(cmd[0] as string, cmd[1] as string[], {stdio: ['ignore', 'pipe', 'pipe']});
  let out = '', err = '';
  c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (err += d));
  c.on('error', () => { picking = false; fail(new Error('no folder picker here: type the folder path instead')); });
  c.on('exit', (code) => {
    picking = false;
    if (code === 0 && out.trim()) return ok({dir: out.trim().replace(/\/$/, '')});
    if (/-128|cancel/i.test(err) || code === 1) return ok({cancelled: true});
    fail(new Error(err.trim() || `the folder picker stopped (${code})`));
  });
});

export const setupAction = async (what: string, body: Record<string, unknown>, onSwitch: () => Promise<void>, busy: () => Promise<string | undefined> = async () => undefined) => {
  if (what === 'repos') {
    if (!ghOk()) throw new Error('GitHub CLI is not signed in: run gh auth login in a terminal');
    const r = spawnSync('gh', ['repo', 'list', '--limit', '100', '--json', 'nameWithOwner,description,visibility,updatedAt'], {encoding: 'utf8'});
    if (r.status !== 0) throw new Error(r.stderr || 'gh repo list failed');
    return {repos: JSON.parse(r.stdout)};
  }
  if (what === 'pick') return pickFolder();
  // Every program the studio needs, into this workspace's .studio/ folder: user level, no admin password.
  if (what === 'install-all') {
    const ws = readConfig().current;
    if (!ws) throw new Error('pick a workspace folder first');
    const w = await busy(); if (w) throw new Error(`The studio is working (${w}): install when it is done.`);
    runJob('Install everything into this workspace', installSteps(ws, ctx?.node ?? process.execPath, platformDir()), () => { linkTools(ws, ctx?.node ?? process.execPath); void onSwitch(); });
    return {ok: true, job};
  }
  if (what === 'remove') {
    const dir = typeof body.dir === 'string' ? body.dir : '';
    if (readConfig().current === dir) { const w = await busy(); if (w) throw new Error(`The studio is working (${w}): wait for it to finish first.`); }
    if (removeWorkspace(dir)) await onSwitch();
    return {ok: true};
  }
  if (what === 'awake') { setKeepAwake(!!body.on); ctx?.applyAwake?.(); return {ok: true, awake: awakeState()}; }
  if (what === 'check-update') {
    const p = platformState();
    if (!p.git || !p.dir) throw new Error('this platform copy is not a git clone: update it with the install command');
    const f = git(p.dir, 'fetch', '--quiet', 'origin');
    if (f.status !== 0) throw new Error(`could not reach GitHub: ${(f.stderr || '').trim().split('\n').pop()}`);
    const log = git(p.dir, 'log', '--format=%h %s', 'HEAD..@{u}').stdout.trim();
    const items = log ? log.split('\n') : [];
    return {behind: items.length, items: items.slice(0, 8), dirty: p.dirty};
  }
  if (what === 'update') {
    const p = platformState();
    if (!p.git || !p.dir) throw new Error('this platform copy is not a git clone: update it with the install command');
    if (p.dirty) throw new Error(`${p.dir} has local changes: update it by hand`);
    const w = await busy();
    if (w) throw new Error(`The studio is working (${w}): wait for it to finish first.`);
    runJob('Update the studio', [{cmd: 'git', args: ['-C', p.dir, 'pull', '--ff-only']}, {cmd: 'npm', args: ['install', '--no-audit', '--no-fund'], cwd: p.dir}], () => {
      // The launcher itself is new code too: the service starts it again (detached, so this process can go).
      // Only when this launcher is the service's: otherwise just the studio restarts (the launcher's new code applies at its next start).
      const svc = {installed: process.env.VP_STUDIO_SERVICE === '1'};
      if (svc.installed && hostOs() === 'darwin') spawn('/bin/sh', ['-c', `sleep 2; launchctl kickstart -k gui/${userInfo().uid}/${SERVICE_LABEL}`], {stdio: 'ignore', detached: true}).unref();
      else if (svc.installed) spawn('/bin/sh', ['-c', `sleep 2; systemctl --user restart ${SERVICE_LABEL}.service`], {stdio: 'ignore', detached: true}).unref();
      else void onSwitch();
    });
    return {ok: true, restarting: true};
  }
  if (what === 'publish') {
    if (!ctx) throw new Error('not running under the launcher');
    const ts = tailscaleInfo(ctx.port);
    if (!ts?.online) throw new Error('sign in to Tailscale on this computer first');
    const r = await new Promise<string>((ok) => { const c = spawn(ts.bin, ['serve', '--bg', String(ctx!.port)], {stdio: ['ignore', 'pipe', 'pipe']}); let t = ''; c.stdout.on('data', (d) => (t += d)); c.stderr.on('data', (d) => (t += d)); const k = setTimeout(() => c.kill(), 20000); c.on('exit', () => { clearTimeout(k); ok(t); }); c.on('error', (e) => ok(e.message)); });
    enableLink = r.match(/https:\/\/login\.tailscale\.com\/f\/serve\S*/)?.[0];
    const served = tailscaleInfo(ctx.port)?.served;
    if (served) enableLink = undefined;
    return {ok: !!served, url: served, enable: enableLink};
  }
  if (what === 'tailscale') {
    const d = String(body.do);
    if (d === 'get') {
      if (hostOs() !== 'darwin') throw new Error('install it in a terminal: curl -fsSL https://tailscale.com/install.sh | sh, then sudo tailscale up');
      spawn('open', ['macappstore://apps.apple.com/app/tailscale/id1475387142'], {stdio: 'ignore', detached: true}).unref();
      return {ok: true};
    }
    if (d === 'open') { spawn(hostOs() === 'darwin' ? 'open' : 'xdg-open', hostOs() === 'darwin' ? ['-a', 'Tailscale'] : ['https://login.tailscale.com'], {stdio: 'ignore', detached: true}).unref(); return {ok: true}; }
    if (d === 'on' || d === 'off') {
      if (!ctx) throw new Error('not running under the launcher');
      if (d === 'on' && !tailscaleState(ctx.port).signedIn) throw new Error('sign in to Tailscale on this computer first');
      const w = await busy();
      if (w) throw new Error(`The studio is working (${w}): wait for it to finish first.`);
      // The service is replaced (with this launcher in it), so the switch runs on its own, outside this process group.
      const args = [ctx.vp, 'studio', 'service', 'install', '--port', String(ctx.port), d === 'on' ? '--remote' : '--lan'];
      spawn('/bin/sh', ['-c', 'sleep 1; exec "$0" "$@"', ctx.node, ...args], {stdio: 'ignore', detached: true, env: process.env}).unref();
      return {ok: true, restarting: true};
    }
    throw new Error('get, open, on or off');
  }
  if (what === 'workspace') {
    const dir = typeof body.dir === 'string' && body.dir.trim() ? body.dir : null;
    if (!dir) throw new Error('give a folder, for example ~/Video Studio');
    const w = await busy();
    if (w) throw new Error(`The studio is working (${w}): wait for it to finish, then switch.`);
    const d = addWorkspace(dir);
    await onSwitch();
    return {ok: true, current: d};
  }
  if (what === 'clone') {
    const repo = typeof body.repo === 'string' && /^[\w.-]+\/[\w.-]+$/.test(body.repo) ? body.repo : null;
    if (!repo) throw new Error('pick a repo (owner/name)');
    const ws = readConfig().current;
    if (!ws || !existsSync(ws)) throw new Error('add a workspace first');
    const dest = join(ws, repo.split('/')[1]);
    if (existsSync(dest)) throw new Error(`${dest} is already there`);
    const steps = [{cmd: 'gh', args: ['repo', 'clone', repo, dest]}];
    runJob(`Clone ${repo}`, steps, () => {
      registerChannel(ws, dest);
      if (existsSync(join(dest, 'package.json'))) runJobChain(dest);
    });
    return {ok: true};
  }
  if (what === 'install') {
    const id = String(body.id) as (typeof INSTALLABLE)[number];
    if (!(INSTALLABLE as readonly string[]).includes(id)) throw new Error('nothing to install by that name');
    const cmd = INSTALL[id][hostOs()];
    runJob(`Install ${id}`, [{cmd: '/bin/bash', args: ['-lc', cmd]}]);
    return {ok: true};
  }
  throw new Error('unknown action');
};
// npm install after a clone: a second job once the clone's is done.
const runJobChain = (dest: string) => setTimeout(() => { try { runJob(`npm install in ${dest.split('/').pop()}`, [{cmd: 'npm', args: ['install'], cwd: dest}]); } catch { /* another job */ } }, 50);

export const setupPage = () => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Studio setup</title>
<style>
  :root { color-scheme: light dark; --ink: #111; --bg: #fafafa; --sf: #fff; --mute: #666; --acc: #d4553f; --ok: #2f8f5b; --line: #ddd; }
  @media (prefers-color-scheme: dark) { :root { --ink: #f2f2f2; --bg: #0c0c0c; --sf: #151515; --mute: #999; --line: #2c2c2c; } }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 15px/1.5 Inter, -apple-system, system-ui, sans-serif; }
  main { max-width: 760px; margin: 0 auto; padding: 40px 20px 80px; display: flex; flex-direction: column; gap: 28px; }
  h1 { margin: 0; font: 600 30px/1.2 'Space Grotesk', Inter, system-ui, sans-serif; }
  h2 { margin: 0 0 10px; font: 12px/1 'Space Mono', ui-monospace, monospace; text-transform: uppercase; letter-spacing: .08em; color: var(--mute); font-weight: 400; }
  .card { background: var(--sf); border: 1px solid var(--line); border-radius: 16px; padding: 6px 16px; }
  .row { display: flex; align-items: center; gap: 12px; padding: 12px 0; border-top: 1px solid var(--line); }
  .row:first-child { border-top: 0; }
  .grow { flex: 1; min-width: 0; }
  .sub { color: var(--mute); font-size: 13px; overflow-wrap: anywhere; }
  .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--mute); flex: none; }
  .dot.ok { background: var(--ok); } .dot.no { background: var(--acc); }
  button { font: 600 14px/1 Inter, system-ui, sans-serif; padding: 10px 16px; border-radius: 999px; border: 1px solid var(--line); cursor: pointer; background: transparent; color: var(--ink); white-space: nowrap; }
  button.main { background: var(--ink); color: var(--bg); border: 0; padding: 14px 22px; font-size: 16px; }
  button:disabled { opacity: .45; cursor: default; }
  input { flex: 1; font: 15px Inter, system-ui, sans-serif; padding: 10px 14px; border-radius: 999px; border: 1px solid var(--line); background: transparent; color: var(--ink); }
  code, pre { font: 12.5px/1.5 'Space Mono', ui-monospace, monospace; }
  pre { background: var(--sf); border: 1px solid var(--line); border-radius: 12px; padding: 12px; max-height: 260px; overflow: auto; white-space: pre-wrap; margin: 0; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
  .err { color: var(--acc); }
  .on { font-weight: 600; }
</style></head>
<body><main>
  <div class="top"><div><h1>Studio setup</h1><div class="sub">Where the studio runs, its workspace, and the programs it needs. Then open it.</div></div><div id="go"></div></div>
  <section><h2>Machine</h2><div class="card"><div class="row"><span class="dot ok"></span><div class="grow"><span class="on">This computer</span><div class="sub">The studio runs here.</div></div><span class="sub">selected</span></div>
    <div class="row"><span class="dot"></span><div class="grow">A cloud machine<div class="sub">Your own server, reached over SSH. Coming later.</div></div><button disabled>Add</button></div></div></section>
  <section><h2>1 · Studio workspace</h2><div class="card" id="ws"><div class="row sub">Checking this computer…</div></div>
    <div class="row" style="border:0"><button id="pick">Choose folder…</button><input id="dir" placeholder="or type one, for example ~/Video Studio"><button id="add">Use this folder</button></div></section>
  <section><h2>2 · Programs</h2><div class="card" id="checks"></div><div class="row" style="border:0;flex-wrap:wrap" id="all"></div></section>
  <section id="jobbox" hidden><h2 id="jobh">Running</h2><pre id="log"></pre></section>
  <section id="s-ts" hidden><h2>3 · Other devices (optional)</h2><div class="card" id="ts"></div></section>
  <section id="s-sys" hidden><h2>This computer</h2><div class="card" id="sys"></div></section>
  <p class="sub">Inside the studio: make or open a channel, connect YouTube, and add your ElevenLabs key in Setup.</p>
  <p class="err" id="err"></p>
</main>
<script>
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const post = async (what, body) => { const r = await fetch('/__launcher/' + what, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body || {})}); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.status); return j; };
  const act = async (what, body) => { $('err').textContent = ''; try { await post(what, body); } catch (e) { $('err').textContent = e.message; } load(); };
  let upd = null, repos = null;
  async function load() {
    const s = await (await fetch('/__launcher/state', {cache: 'no-store'})).json();
    const cur = s.workspaces.find((w) => w.dir === s.current);
    $('ws').innerHTML = s.workspaces.length ? s.workspaces.map((w) => '<div class="row"><span class="dot ' + (w.dir === s.current ? 'ok' : '') + '"></span><div class="grow"><div class="' + (w.dir === s.current ? 'on' : '') + '">' + esc(w.name) + (w.exists ? '' : ' <span class="err">(folder missing)</span>') + '</div><div class="sub">' + esc(w.dir) + '</div></div>' + (w.dir === s.current ? '<span class="sub">open</span>' : '<button data-ws="' + esc(w.dir) + '">Open this</button>') + ' <button data-rm="' + esc(w.dir) + '" title="Take it off the list">Remove</button>'+ '</div>').join('') : '<div class="row sub">No workspace yet. Add a folder below: an empty one is fine.</div>';
    document.querySelectorAll('[data-ws]').forEach((b) => b.onclick = () => act('workspace', {dir: b.dataset.ws}));
    $('checks').innerHTML = s.checks.map((k) => '<div class="row"><span class="dot ' + (k.ok ? 'ok' : k.required ? 'no' : '') + '"></span><div class="grow">' + esc(k.label) + (k.required ? '' : ' <span class="sub">(optional)</span>') + '<div class="sub">' + esc(k.ok ? k.detail : (k.fix || '') + (k.command ? ' ' : '')) + (k.ok || !k.command ? '' : '<code>' + esc(k.command) + '</code>') + '</div></div>' + (k.ok && ['git', 'ffmpeg', 'claude', 'python', 'node'].includes(k.id) ? '<span class="sub">' + (s.local && s.local[k.id] ? 'in this workspace' : 'on this computer') + '</span>' : '') + '</div>').join('');
    { const L = s.local, busy = s.job && s.job.status === 'running';
      const have = L && L.git && L.ffmpeg && L.claude && L.python;
      $('all').innerHTML = !cur ? '<span class="sub">Pick a workspace folder first.</span>'
        : '<button class="main" id="install"' + (busy ? ' disabled' : '') + '>' + (have ? 'Reinstall everything' : 'Install everything') + '</button><span class="sub grow">git, Python with the render engine, FFmpeg and Claude Code go into <code>' + esc(L ? L.dir : '.studio') + '</code>. Nothing goes on the rest of this computer and no admin password is asked. Delete that folder to remove them.</span>';
      if ($('install')) $('install').onclick = () => act('install-all');
    }
    $('jobbox').hidden = !s.job;
    if (s.job) { $('jobh').textContent = s.job.label + (s.job.status === 'running' ? ' · running' : s.job.status === 'done' ? ' · done' : ' · failed'); const l = $('log'); const end = l.scrollTop + l.clientHeight >= l.scrollHeight - 8; l.textContent = s.job.log.join('\\n'); if (end) l.scrollTop = l.scrollHeight; }

    const t = s.tailscale; $('s-ts').hidden = !t;
    if (t) {
      const phone = t.getQr ? '<br>On your phone, scan this to get the Tailscale app:<div style="background:#fff;display:inline-block;padding:6px;border-radius:10px;margin-top:8px">' + t.getQr + '</div>' : '';
      const st = !t.installed ? ['', 'Not installed', '<button data-ts="get">Get Tailscale</button>', 'Free. It lets your phone and other computers open this studio privately, from anywhere. It is a system app, so it installs from the App Store rather than into the workspace.' + phone]
        : !t.signedIn ? ['no', 'Installed, not signed in', '<button data-ts="open">Open Tailscale to sign in</button>', 'Sign in with Google, GitHub or Apple, and with the same account in the Tailscale app on your phone.' + phone]
        : !t.on ? ['', 'Signed in as ' + esc(t.owner || t.host), '<button data-ts="on">Turn on</button>', 'The studio restarts in Tailscale mode and gets an https address that works only on your signed-in devices.']
        : t.url ? ['ok', 'On: open it on your other devices', '<button data-ts="off">Turn off</button>', '<a href="' + esc(t.url) + '" style="color:inherit"><code>' + esc(t.url) + '</code></a><br>On a phone or tablet with Tailscale signed in, scan this to open it (the page remembers it):<div style="background:#fff;display:inline-block;padding:6px;border-radius:10px;margin-top:8px">' + (t.qr || '') + '</div>']
        : ['no', 'On, but the address is not published yet', '<button data-ts="publish">Publish address</button>', t.enable ? 'Tailscale needs HTTPS turned on for your account once: <a href="' + esc(t.enable) + '" target="_blank" style="color:inherit">turn it on here</a>, then press Publish address.' : 'Press Publish address.'];
      $('ts').innerHTML = '<div class="row"><span class="dot ' + st[0] + '"></span><div class="grow">' + st[1] + '<div class="sub">' + st[3] + '</div></div>' + ((!t.service && /data-ts="(on|off|publish)/.test(st[2])) ? '<span class="sub">needs the studio service</span>' : st[2]) + '</div>';
      document.querySelectorAll('[data-ts]').forEach((b) => b.onclick = async () => {
        if (b.dataset.ts === 'off' && !confirm('Turn off Tailscale mode? Phones go back to the Wi-Fi address.')) return;
        b.disabled = true; $('err').textContent = '';
        try { const r = b.dataset.ts === 'publish' ? await post('publish') : await post('tailscale', {do: b.dataset.ts}); if (r.restarting) { b.textContent = 'Restarting…'; await new Promise((ok) => setTimeout(ok, 9000)); } } catch (e) { $('err').textContent = e.message; }
        load();
      });
    }

    $('s-sys').hidden = !s.platform && !s.awake;
    { const rows = [];
      const a = s.awake;
      if (a && a.supported) rows.push('<div class="row"><span class="dot ' + (a.on ? 'ok' : '') + '"></span><div class="grow">Keep this computer awake while plugged in<div class="sub">' + (a.on ? 'On: phones reach the studio whenever this computer is on power. On battery it sleeps as usual' + (a.power === 'battery' ? ' (on battery now).' : '.') : 'Off: when it sleeps, the studio is unreachable from phones.') + '</div></div><button data-awake="' + (a.on ? '0' : '1') + '">' + (a.on ? 'Turn off' : 'Turn on') + '</button></div>');
      const p = s.platform;
      if (p && p.git) rows.push('<div class="row"><span class="dot ok"></span><div class="grow">Studio version ' + esc(p.version) + '<div class="sub">' + esc(p.subject) + ' · ' + esc(new Date(p.date).toLocaleDateString()) + (upd ? (upd.behind ? '<br><b>' + upd.behind + ' update' + (upd.behind > 1 ? 's' : '') + ':</b> ' + upd.items.map((i) => esc(i.replace(/^[0-9a-f]+ /, ''))).join(' · ') : '<br>Up to date.') : '') + '</div></div>' + (upd && upd.behind ? '<button data-upd="go"' + (s.job && s.job.status === 'running' ? ' disabled' : '') + '>Update now</button>' : '<button data-upd="check">Check for updates</button>') + '</div>');
      $('sys').innerHTML = rows.join('');
    }
    document.querySelectorAll('[data-awake]').forEach((b) => b.onclick = () => act('awake', {on: b.dataset.awake === '1'}));
    document.querySelectorAll('[data-upd]').forEach((b) => b.onclick = async () => {
      b.disabled = true; $('err').textContent = '';
      try {
        if (b.dataset.upd === 'check') { b.textContent = 'Checking…'; upd = await post('check-update'); }
        else { if (!confirm('Update the studio now? It restarts when the update is installed.')) { b.disabled = false; return; } await post('update'); upd = null; }
      } catch (e) { $('err').textContent = e.message; }
      load();
    });
    document.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { if (confirm('Take ' + b.dataset.rm + ' off the list? Its files stay where they are.')) act('remove', {dir: b.dataset.rm}); });
    const needed = s.checks.filter((k) => k.required && !k.ok && k.id !== 'claude-login');
    $('go').innerHTML = s.running ? '<button class="main" onclick="location.href=\\'/\\'">Open the studio</button>' : '<button class="main" id="start"' + (cur && !needed.length ? '' : ' disabled title="Add a workspace and install what is required first"') + '>Start studio</button>';
    if ($('start')) $('start').onclick = async () => { $('start').disabled = true; $('start').textContent = 'Starting…'; await act('start'); location.href = '/'; };
    clearTimeout(window.t); window.t = setTimeout(load, s.job && s.job.status === 'running' ? 1200 : 5000);
  }
  $('add').onclick = () => act('workspace', {dir: $('dir').value});
  $('pick').onclick = async () => { $('err').textContent = ''; $('pick').disabled = true; $('pick').textContent = 'Look for the Finder window…'; try { const r = await post('pick'); if (r.dir) await act('workspace', {dir: r.dir}); } catch (e) { $('err').textContent = e.message; } $('pick').disabled = false; $('pick').textContent = 'Choose folder…'; };
  load();
</script>
</body></html>
`;
