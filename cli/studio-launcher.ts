/**
 * The studio's launcher: the one address of the studio (its port, 4318 by default). It runs the studio as its child on
 * a private port and passes every request through to it. While the studio runs, the address is the studio; while it is
 * stopped, the same address shows Start studio (on this computer; phones see that it is stopped). The background service
 * runs it at login (src/studio/service.ts).
 *   /__launcher/status                       {running, ready, ...}
 *   POST /__launcher/start | stop | restart  from this computer only
 * The studio's own Restart and Stop exit it with RESTART_CODE (start it again) or 0 (leave it stopped). A studio that
 * crashes is started again after a short wait (not more than 5 times in 2 minutes).
 * Which workspace it opens, and the setup before the first start, are on its setup page (cli/studio-setup-page.ts).
 * --remote (Tailscale): this computer only, `tailscale serve` publishes the address to your tailnet over https.
 *   vp studio launcher [--workspace <dir>] [--port 4330] [--lan | --remote] [--no-autostart]
 */
import {toolsEnv} from '../src/studio/localtools';
import {spawn, type ChildProcess} from 'node:child_process';
import {createWriteStream, existsSync, mkdirSync} from 'node:fs';
import {createServer, request} from 'node:http';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {RESTART_CODE, SERVICE_ENV} from '../src/studio/service';
import {hostName, isLoopbackAddr} from '../src/host/remote';
import {configFile, readConfig, summarize} from '../src/studio/workspaces';
import {setupAction, setupContext, setupPage, setupState} from './studio-setup-page';
import {dirname} from 'node:path';

/** Set in the studio's environment when it runs behind the launcher: the path of the launcher's controls. */
export const LAUNCHER_ENV = 'VP_STUDIO_LAUNCHER';
export const LAUNCHER_PATH = '/__launcher';
/** The studio behind the launcher trusts the visitor address the launcher passes only with this secret. */
export const PROXY_ENV = 'VP_STUDIO_PROXY';
export const PUBLIC_PORT_ENV = 'VP_STUDIO_PUBLIC_PORT';
/** The studio's private port behind the launcher. */
export const innerPort = (port: number) => port + 10000;
/** The hosted setup page (GitHub Pages) allowed to reach the launcher from a browser on this computer. */
export const SETUP_URL = process.env.VP_STUDIO_SETUP_URL ?? 'https://yashodharpalkuru.github.io/studio-setup/';
export const SETUP_ORIGIN = new URL(SETUP_URL).origin;

export const launcherPage = (o: {running: boolean; starting: boolean; port: number; lastExit?: string; log: string; here: boolean}) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Video studio</title>
<style>
  :root { color-scheme: light dark; --ink: #111; --bg: #fafafa; --mute: #666; --acc: #d4553f; --line: #ddd; }
  @media (prefers-color-scheme: dark) { :root { --ink: #f2f2f2; --bg: #0c0c0c; --mute: #999; --line: #333; } }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: var(--bg); color: var(--ink);
    font: 16px/1.5 Inter, -apple-system, system-ui, sans-serif; }
  main { width: min(440px, 90vw); display: flex; flex-direction: column; gap: 18px; }
  h1 { margin: 0; font: 600 28px/1.2 'Space Grotesk', Inter, system-ui, sans-serif; }
  .state { display: flex; align-items: center; gap: 10px; font: 13px/1 'Space Mono', ui-monospace, monospace; color: var(--mute); text-transform: uppercase; letter-spacing: .06em; }
  .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--mute); }
  .dot.on { background: var(--acc); animation: p 1.2s ease-in-out infinite; }
  @keyframes p { 50% { opacity: .35; } }
  button { font: 600 16px/1 Inter, system-ui, sans-serif; padding: 14px 22px; border-radius: 999px; border: 0; cursor: pointer; background: var(--ink); color: var(--bg); }
  button:disabled { opacity: .5; cursor: default; }
  p { margin: 0; color: var(--mute); font-size: 14px; }
  code { font: 12.5px 'Space Mono', ui-monospace, monospace; }
</style></head>
<body><main>
  <h1>Video studio</h1>
  <div class="state"><span class="dot${o.starting ? ' on' : ''}"></span><span id="s">${o.starting ? 'Starting…' : o.running ? 'Running, not answering this time' : 'Stopped'}</span></div>
  ${o.running && !o.starting ? '<button id="again" onclick="location.reload()">Try again</button>' : o.here ? `<button id="go"${o.starting ? ' disabled' : ''}>${o.starting ? 'Starting…' : 'Start studio'}</button>` : '<p>Start it on the studio computer: open this address there and press Start studio. This page opens the studio once it runs.</p>'}
  ${o.lastExit ? `<p>Last stop: ${o.lastExit}</p>` : ''}
  ${o.here ? '<p><a href="/__launcher/setup" style="color:inherit">Workspaces and setup</a></p>' : ''}
  ${o.here ? `<p>This address is always here while this computer is on: the studio when it runs, this page when it is stopped. Log: <code>${o.log}</code></p>` : ''}
</main>
<script>
  const go = document.getElementById('go'), s = document.getElementById('s'), dot = document.querySelector('.dot');
  const open = () => { location.reload(); };
  const wait = async () => {
    for (let i = 0; i < 90; i++) {
      try { const r = await (await fetch('/__launcher/status', {cache: 'no-store'})).json(); if (r.ready) return open(); if (!r.running && !r.starting) break; } catch {}
      await new Promise((ok) => setTimeout(ok, 1000));
    }
    s.textContent = 'Did not start: see the log'; dot.classList.remove('on'); go.disabled = false; go.textContent = 'Try again';
  };
  if (!go) { setInterval(async () => { try { const r = await (await fetch('/__launcher/status', {cache: 'no-store'})).json(); if (r.ready) open(); } catch {} }, 4000); }
  else go.onclick = async () => { go.disabled = true; go.textContent = 'Starting…'; s.textContent = 'Starting…'; dot.classList.add('on'); await fetch('/__launcher/start', {method: 'POST'}); wait(); };
  ${o.starting ? 'wait();' : ''}
  // Running but one request failed (busy for a moment): try the page again by itself.
  ${o.running && !o.starting ? 'setTimeout(() => location.reload(), 2500);' : ''}
</script>
</body></html>
`;

export const runLauncher = (o: {node: string; vp: string; port: number; lan: boolean; remote?: boolean; autostart: boolean}) => {
  /** The workspace the studio opens: the one picked on the setup page. */
  const ws = () => { const c = readConfig().current; return c && existsSync(c) ? c : undefined; };
  const inner = innerPort(o.port), secret = randomBytes(18).toString('base64url');
  // Keep this computer awake while on power (caffeinate -s ends with this process; on battery macOS sleeps as usual).
  let awake: ChildProcess | null = null;
  const applyAwake = () => {
    const want = process.platform === 'darwin' && readConfig().keepAwake !== false;
    if (want && !awake) { awake = spawn('caffeinate', ['-s', '-w', String(process.pid)], {stdio: 'ignore'}); awake.on('exit', () => { awake = null; }); say('keeping this computer awake while on power'); }
    if (!want && awake) { awake.kill(); awake = null; say('this computer may sleep again'); }
  };
  setupContext({node: o.node, vp: o.vp, port: o.port, applyAwake});
  const log = join(dirname(configFile()), 'studio.log');
  mkdirSync(dirname(log), {recursive: true});
  const out = createWriteStream(log, {flags: 'a'});
  // The service sends this process's output to the same log, so write each line once.
  const say = (m: string) => { const l = `[launcher ${new Date().toISOString()}] ${m}\n`; if (process.env[SERVICE_ENV] === '1') process.stdout.write(l); else { out.write(l); process.stdout.write(l); } };
  let child: ChildProcess | null = null, startedAt: string | undefined, lastExit: string | undefined, ready = false, crashes: number[] = [];

  // Ready when the studio answers on its port (it may still be loading for a second or two after the spawn).
  const probe = () => new Promise<boolean>((ok) => {
    const r = request({host: '127.0.0.1', port: inner, path: '/api/studio', method: 'GET', headers: {'x-vp-studio': '1'}, timeout: 1500}, (res) => { res.resume(); ok((res.statusCode ?? 500) < 500); });
    r.on('error', () => ok(false)); r.on('timeout', () => { r.destroy(); ok(false); }); r.end();
  });
  const watchReady = async () => { for (let i = 0; i < 120 && child && !ready; i++) { if (await probe()) { ready = true; say(`studio ready on port ${o.port}`); return; } await new Promise((r) => setTimeout(r, 500)); } };

  const start = () => {
    const workspace = ws();
    if (child || !workspace) return;
    ready = false; startedAt = new Date().toISOString();
    const args = [o.vp, 'studio', '--workspace', workspace, '--port', String(inner), ...(o.lan ? ['--lan'] : o.remote ? ['--remote'] : [])];
    say(`starting the studio: ${args.slice(1).join(' ')}`);
    const viaService = process.env[SERVICE_ENV] === '1';
    const c = spawn(o.node, args, {cwd: workspace, env: {...toolsEnv(workspace), [SERVICE_ENV]: '1', [LAUNCHER_ENV]: LAUNCHER_PATH, [PROXY_ENV]: secret, [PUBLIC_PORT_ENV]: String(o.port)}, stdio: viaService ? ['ignore', 'inherit', 'inherit'] : ['ignore', 'pipe', 'pipe']});
    if (!viaService) { c.stdout?.pipe(out, {end: false}); c.stderr?.pipe(out, {end: false}); }
    child = c;
    c.on('exit', (code, sig) => {
      child = null; ready = false;
      lastExit = `${new Date().toLocaleString()} (${sig ?? `exit ${code}`})`;
      say(`studio stopped: ${sig ?? `exit ${code}`}`);
      if (code === RESTART_CODE) { setTimeout(start, 800); return; }
      if (code === 0 || sig === 'SIGTERM' || sig === 'SIGINT') return;
      // A crash: start it again, unless it keeps crashing.
      crashes = [...crashes.filter((t) => Date.now() - t < 120000), Date.now()];
      if (crashes.length <= 5) setTimeout(start, 3000); else say('the studio crashed 5 times in 2 minutes: left stopped (press Start studio)');
    });
    void watchReady();
  };
  const stop = () => new Promise<void>((ok) => {
    if (!child) return ok();
    const c = child;
    c.once('exit', () => ok());
    c.kill('SIGTERM');
    setTimeout(() => { if (child === c) c.kill('SIGKILL'); }, 8000);
  });

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    // This computer: a loopback socket and a loopback Host (no DNS rebinding), and no page from another site.
    const here = isLoopbackAddr(req.socket.remoteAddress) && ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostName(req.headers.host));
    const json = (code: number, v: unknown) => { res.writeHead(code, {'content-type': 'application/json', 'cache-control': 'no-store'}); res.end(JSON.stringify(v)); };
    if (url.pathname.startsWith(`${LAUNCHER_PATH}/`)) {
      const what = url.pathname.slice(LAUNCHER_PATH.length + 1);
      // The hosted setup page (one https address) may read and drive setup, from a browser on this computer.
      const hosted = !!req.headers.origin && req.headers.origin === SETUP_ORIGIN;
      if (hosted) { res.setHeader('access-control-allow-origin', SETUP_ORIGIN); res.setHeader('vary', 'origin'); }
      if (req.method === 'OPTIONS') {
        if (!hosted) return json(403, {error: 'not this page'});
        res.writeHead(204, {'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type',
          // Chrome's check before a public page reaches this computer (Private Network Access / Local Network Access)
          ...(req.headers['access-control-request-private-network'] ? {'access-control-allow-private-network': 'true'} : {}), 'access-control-max-age': '600'});
        return res.end();
      }
      if (what === 'status' && req.method === 'GET') return json(200, {running: !!child, starting: !!child && !ready, ready, port: o.port, pid: child?.pid, startedAt, lastExit, workspace: ws() ?? null});
      if (!here || (req.headers.origin && !hosted && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.origin))) return json(403, {error: 'only on the studio computer'});
      if (what === 'setup' && req.method === 'GET') { res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'}); return res.end(setupPage()); }
      if (what === 'state' && req.method === 'GET') return json(200, setupState(!!child));
      if (what === 'workspaces' && req.method === 'GET') { const c = readConfig(); return json(200, {current: c.current, workspaces: c.workspaces.map(summarize)}); }
      try {
        if (what === 'repos' && req.method === 'GET') return json(200, await setupAction('repos', {}, async () => {}));
        if (req.method === 'POST' && ['workspace', 'clone', 'install', 'install-all', 'pick', 'tailscale', 'publish', 'remove', 'awake', 'check-update', 'update'].includes(what)) {
          let raw = ''; for await (const c of req) { raw += c; if (raw.length > 1e5) throw new Error('too large'); }
          const body = raw ? JSON.parse(raw) : {};
          // Another workspace: the studio opens it now if it was running (it asks first in the page if work is running).
          const busy = () => new Promise<string | undefined>((ok) => {
            if (!ready) return ok(undefined);
            const r = request({host: '127.0.0.1', port: inner, path: '/api/studio', headers: {'x-vp-studio': '1'}, timeout: 3000}, (res) => { let t = ''; res.on('data', (c) => (t += c)); res.on('end', () => { try { ok(JSON.parse(t).working); } catch { ok(undefined); } }); });
            r.on('error', () => ok(undefined)); r.end();
          });
          return json(200, await setupAction(what, body, async () => { if (child) { say(`workspace: ${ws()}`); await stop(); start(); } }, busy));
        }
      } catch (e) { return json(400, {error: (e as Error).message}); }
      if (req.method !== 'POST') return json(404, {error: 'status, setup, state, start, stop or restart'});
      if (what === 'start') { crashes = []; if (!ws()) return json(409, {error: 'add a workspace first'}); start(); return json(200, {ok: true}); }
      if (what === 'stop') { await stop(); return json(200, {ok: true}); }
      if (what === 'restart') { await stop(); start(); return json(200, {ok: true}); }
      return json(404, {error: 'start, stop or restart'});
    }
    const down = () => {
      if (url.pathname.startsWith('/api/')) return json(503, {error: child ? 'The studio is starting' : 'The studio is stopped'});
      res.writeHead(503, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
      res.end(launcherPage({running: !!child, starting: !!child && !ready, port: o.port, lastExit, log, here}));
    };
    if (!ws() && here && !url.pathname.startsWith('/api/')) { res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'}); return res.end(setupPage()); }
    if (!ready) return down();
    // Through to the studio, with the visitor's address (its access rules use it) under the secret only the studio knows.
    const headers = {...req.headers};
    delete headers['x-vp-proxy']; delete headers['x-vp-peer']; delete headers['x-vp-peer-port'];
    const up = request({host: '127.0.0.1', port: inner, method: req.method, path: req.url, headers: {...headers, 'x-vp-proxy': secret, 'x-vp-peer': req.socket.remoteAddress ?? '', 'x-vp-peer-port': String(req.socket.remotePort ?? '')}}, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    up.on('error', () => { if (!res.headersSent) down(); else res.destroy(); });
    req.on('aborted', () => up.destroy());
    res.on('close', () => up.destroy());
    req.pipe(up);
  });
  // The idea scout's run times, for every channel of the workspace, whether the studio runs or not. `--if-due` makes
  // each check cheap (no Claude unless a run time passed); a missed time (asleep, off) runs once at the next check.
  let scouting: ChildProcess | null = null;
  const scoutTick = () => {
    const workspace = ws();
    if (scouting || !workspace) return;
    const c = spawn(o.node, [o.vp, 'ideas', 'scout', '--all', '--if-due', '--workspace', workspace], {cwd: workspace, env: toolsEnv(workspace), stdio: ['ignore', 'pipe', 'pipe']});
    scouting = c;
    const lines: string[] = [];
    c.stdout?.on('data', (b) => lines.push(String(b))); c.stderr?.on('data', (b) => lines.push(String(b)));
    c.on('exit', () => { scouting = null; const t = lines.join('').split('\n').filter((l) => l.trim() && !l.includes('skipped (not due yet)')); if (t.length) say(`ideas: ${t.join(' | ')}`); });
    c.on('error', () => { scouting = null; });
  };
  setTimeout(scoutTick, 90e3).unref();
  setInterval(scoutTick, 10 * 60e3).unref();
  server.requestTimeout = 0; // a big upload from a phone (cli/studio/server.ts)
  server.listen(o.port, o.lan ? '0.0.0.0' : '127.0.0.1', () => { say(`launcher on http://localhost:${o.port} (the studio runs behind it on ${inner})`); applyAwake(); if (o.autostart) start(); });
  server.on('error', (e) => { say(`launcher could not listen on ${o.port}: ${(e as Error).message}`); process.exit(1); });
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, async () => { say(`launcher: ${sig}`); await stop(); process.exit(0); });
};
