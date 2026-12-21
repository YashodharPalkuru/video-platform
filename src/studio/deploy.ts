/**
 * `vp studio deploy`: bring this studio's platform copy up to date and restart the studio, without killing its work.
 *
 * A restart stops every job the studio runs (a build, a scene render) and every answer Claude is writing. So a deploy
 * first waits until the studio says it is idle (GET /api/studio has no "working"), for at most --wait minutes (10 by
 * default), then fast-forwards the copy and restarts. A job still running when the wait runs out is not lost: the new
 * studio starts the safe steps again on its own (cli/studio-tools.ts Tools.resume) and tells the video's chat.
 *
 * Use this, not `git merge` + `launchctl kickstart`, for every deploy (people, threads and loops alike).
 */
import {spawnSync} from 'node:child_process';
import {userInfo} from 'node:os';
import {SERVICE_LABEL, serviceState, tellLauncher} from './service';

export const DEFAULT_WAIT_MIN = 10;

/** What the studio on this port is doing ("Claude, 1 job"), or null when idle or not running. */
export const studioWorking = async (port: number, f: typeof fetch = fetch): Promise<string | null> => {
  try {
    const r = await f(`http://127.0.0.1:${port}/api/studio`, {headers: {'x-vp-studio': '1'}, signal: AbortSignal.timeout(5000)});
    if (!r.ok) return null;
    const j = await r.json() as {working?: string};
    return j.working || null;
  } catch { return null; }
};

/** Wait until busy() says nothing is working, or maxMs passes. */
export const waitForIdle = async (busy: () => Promise<string | null>, o: {maxMs: number; everyMs?: number; sleep?: (ms: number) => Promise<void>; now?: () => number; say?: (s: string) => void}) => {
  const now = o.now ?? Date.now, sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms))), every = o.everyMs ?? 15_000;
  const t0 = now();
  let last: string | null = await busy(), said = '';
  while (last && now() - t0 < o.maxMs) {
    if (last !== said) { o.say?.(`waiting: the studio is working (${last}); at most ${Math.ceil((o.maxMs - (now() - t0)) / 60_000)} min more`); said = last; }
    await sleep(Math.min(every, Math.max(0, o.maxMs - (now() - t0))));
    last = await busy();
  }
  return {idle: !last, working: last, waitedMs: now() - t0};
};

const git = (dir: string, ...a: string[]) => spawnSync('git', ['-C', dir, ...a], {encoding: 'utf8', timeout: 120_000});

export type DeployOpts = {dir: string; waitMin?: number; restart?: boolean; port?: number; say?: (s: string) => void};
/** Fetch, wait for the studio to be idle, fast-forward, npm install when the lockfile moved, restart. */
export const deploy = async (o: DeployOpts): Promise<{ok: boolean; message: string}> => {
  const say = o.say ?? console.log;
  if (git(o.dir, 'rev-parse', '--git-dir').status !== 0) return {ok: false, message: `${o.dir} is not a git clone`};
  const f = git(o.dir, 'fetch', '--quiet', 'origin');
  if (f.status !== 0) return {ok: false, message: `could not fetch: ${(f.stderr || '').trim().split('\n').pop()}`};
  const behind = Number(git(o.dir, 'rev-list', '--count', 'HEAD..@{u}').stdout.trim()) || 0;
  if (!behind && !o.restart) return {ok: true, message: 'up to date: nothing to deploy'};
  if (git(o.dir, 'status', '--porcelain', '--untracked-files=no').stdout.trim()) return {ok: false, message: `${o.dir} has local changes: deploy by hand`};
  const svc = serviceState();
  const port = o.port ?? svc.spec?.port ?? 4318;
  const waitMin = o.waitMin ?? DEFAULT_WAIT_MIN;
  const w = await waitForIdle(() => studioWorking(port), {maxMs: waitMin * 60_000, say});
  if (!w.idle) say(`still working after ${waitMin} min (${w.working}): restarting anyway; the studio starts its build and scene jobs again by itself`);
  let install = false;
  if (behind) {
    install = git(o.dir, 'diff', '--name-only', 'HEAD', '@{u}', '--', 'package.json', 'package-lock.json').stdout.trim().length > 0;
    const m = git(o.dir, 'merge', '--ff-only', '@{u}');
    if (m.status !== 0) return {ok: false, message: `could not fast-forward: ${(m.stderr || m.stdout).trim().split('\n').pop()}`};
    say(`updated ${behind} commit${behind > 1 ? 's' : ''}: ${git(o.dir, 'log', '-1', '--format=%h %s').stdout.trim()}`);
  }
  if (install) {
    const n = spawnSync('npm', ['install', '--no-audit', '--no-fund'], {cwd: o.dir, encoding: 'utf8', stdio: 'inherit'});
    if (n.status !== 0) return {ok: false, message: 'npm install failed: the studio was not restarted'};
  }
  if (svc.installed && process.platform === 'darwin') {
    const k = spawnSync('launchctl', ['kickstart', '-k', `gui/${userInfo().uid}/${SERVICE_LABEL}`], {encoding: 'utf8'});
    if (k.status !== 0) return {ok: false, message: `could not restart the service: ${(k.stderr || '').trim()}`};
  } else if (svc.installed) {
    const k = spawnSync('systemctl', ['--user', 'restart', `${SERVICE_LABEL}.service`], {encoding: 'utf8'});
    if (k.status !== 0) return {ok: false, message: `could not restart the service: ${(k.stderr || '').trim()}`};
  } else {
    const r = await tellLauncher('restart', port);
    if (!r.ok) return {ok: false, message: `updated, but could not restart the studio: ${r.out}`};
  }
  return {ok: true, message: `restarted the studio${w.waitedMs > 1000 ? ` after waiting ${Math.round(w.waitedMs / 60_000)} min` : ''}`};
};
