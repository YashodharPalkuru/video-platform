/**
 * The studio's launcher: a tiny page that is always there (the background service runs it at login), so the studio
 * can be started and stopped from the browser. It runs the studio as its child:
 *   http://localhost:<launcher port>/   the studio when it runs (a redirect), else a page with Start studio
 *   POST /start  /stop  /restart        (from this computer only)
 *   GET  /status                        {running, port, pid, startedAt, lastExit}
 * The studio's own Restart and Stop buttons exit it with RESTART_CODE (start it again) or 0 (leave it stopped).
 * A studio that crashes is started again after a short wait (not more than 5 times in 2 minutes).
 *   vp studio launcher --workspace <dir> [--port 4330] [--lan] [--launcher-port 4329] [--no-autostart]
 */
import {spawn, type ChildProcess} from 'node:child_process';
import {createWriteStream} from 'node:fs';
import {createServer, request} from 'node:http';
import {join} from 'node:path';
import {RESTART_CODE, SERVICE_ENV} from '../src/studio/service';

export const LAUNCHER_ENV = 'VP_STUDIO_LAUNCHER';

export const launcherPage = (o: {running: boolean; starting: boolean; port: number; lastExit?: string; log: string}) => `<!doctype html>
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
  <div class="state"><span class="dot${o.starting ? ' on' : ''}"></span><span id="s">${o.starting ? 'Starting…' : o.running ? 'Running' : 'Stopped'}</span></div>
  <button id="go"${o.starting ? ' disabled' : ''}>${o.starting ? 'Starting…' : 'Start studio'}</button>
  ${o.lastExit ? `<p>Last stop: ${o.lastExit}</p>` : ''}
  <p>Bookmark this page: it is always here while this computer is on, and opens the studio when it is running. Log: <code>${o.log}</code></p>
</main>
<script>
  const go = document.getElementById('go'), s = document.getElementById('s'), dot = document.querySelector('.dot');
  const open = () => { location.href = location.protocol + '//' + location.hostname + ':${o.port}/'; };
  const wait = async () => {
    for (let i = 0; i < 90; i++) {
      try { const r = await (await fetch('/status', {cache: 'no-store'})).json(); if (r.ready) return open(); if (!r.running && !r.starting) break; } catch {}
      await new Promise((ok) => setTimeout(ok, 1000));
    }
    s.textContent = 'Did not start: see the log'; dot.classList.remove('on'); go.disabled = false; go.textContent = 'Try again';
  };
  go.onclick = async () => { go.disabled = true; go.textContent = 'Starting…'; s.textContent = 'Starting…'; dot.classList.add('on'); await fetch('/start', {method: 'POST'}); wait(); };
  ${o.starting ? 'wait();' : ''}
</script>
</body></html>
`;

export const runLauncher = (o: {node: string; vp: string; workspace: string; port: number; lan: boolean; launcherPort: number; autostart: boolean}) => {
  const log = join(o.workspace, '.studio.log');
  const out = createWriteStream(log, {flags: 'a'});
  // The service sends this process's output to the same log, so write each line once.
  const say = (m: string) => { const l = `[launcher ${new Date().toISOString()}] ${m}\n`; if (process.env[SERVICE_ENV] === '1') process.stdout.write(l); else { out.write(l); process.stdout.write(l); } };
  let child: ChildProcess | null = null, startedAt: string | undefined, lastExit: string | undefined, ready = false, crashes: number[] = [];
  const self = `http://localhost:${o.launcherPort}`;

  // Ready when the studio answers on its port (it may still be loading for a second or two after the spawn).
  const probe = () => new Promise<boolean>((ok) => {
    const r = request({host: '127.0.0.1', port: o.port, path: '/api/studio', method: 'GET', headers: {'x-vp-studio': '1'}, timeout: 1500}, (res) => { res.resume(); ok((res.statusCode ?? 500) < 500); });
    r.on('error', () => ok(false)); r.on('timeout', () => { r.destroy(); ok(false); }); r.end();
  });
  const watchReady = async () => { for (let i = 0; i < 120 && child && !ready; i++) { if (await probe()) { ready = true; say(`studio ready on port ${o.port}`); return; } await new Promise((r) => setTimeout(r, 500)); } };

  const start = () => {
    if (child) return;
    ready = false; startedAt = new Date().toISOString();
    const args = [o.vp, 'studio', '--workspace', o.workspace, '--port', String(o.port), ...(o.lan ? ['--lan'] : [])];
    say(`starting the studio: ${args.slice(1).join(' ')}`);
    const viaService = process.env[SERVICE_ENV] === '1';
    const c = spawn(o.node, args, {cwd: o.workspace, env: {...process.env, [SERVICE_ENV]: '1', [LAUNCHER_ENV]: self}, stdio: viaService ? ['ignore', 'inherit', 'inherit'] : ['ignore', 'pipe', 'pipe']});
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
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '');
    const url = new URL(req.url ?? '/', 'http://x');
    const json = (code: number, v: unknown) => { res.writeHead(code, {'content-type': 'application/json', 'cache-control': 'no-store'}); res.end(JSON.stringify(v)); };
    if (url.pathname === '/status') return json(200, {running: !!child, starting: !!child && !ready, ready, port: o.port, pid: child?.pid, startedAt, lastExit});
    if (req.method === 'POST') {
      // Only a page on this computer may start or stop it (a page on another site cannot read the answer, but could send).
      if (!local || (req.headers.origin && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.origin))) return json(403, {error: 'only from this computer'});
      if (url.pathname === '/start') { crashes = []; start(); return json(200, {ok: true}); }
      if (url.pathname === '/stop') { await stop(); return json(200, {ok: true}); }
      if (url.pathname === '/restart') { await stop(); start(); return json(200, {ok: true}); }
      return json(404, {error: 'start, stop or restart'});
    }
    if (url.pathname === '/' && ready) { res.writeHead(302, {location: `http://${(req.headers.host ?? 'localhost').split(':')[0]}:${o.port}/`}); return res.end(); }
    res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
    res.end(launcherPage({running: !!child, starting: !!child && !ready, port: o.port, lastExit, log}));
  });
  server.listen(o.launcherPort, '127.0.0.1', () => { say(`launcher on ${self}`); if (o.autostart) start(); });
  server.on('error', (e) => { say(`launcher could not listen on ${o.launcherPort}: ${(e as Error).message}`); process.exit(1); });
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, async () => { say(`launcher: ${sig}`); await stop(); process.exit(0); });
};
