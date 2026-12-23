/**
 * Where a render keeps its temporary files. Remotion copies the scene code and all of public/ into the temp folder for
 * every render and removes it when the render ends, but not when it is stopped or killed (396 copies were left,
 * 37 GB, on one Mac by 23 Dec 2026). So each vp process that renders gets a temp folder of its own, named by its
 * process id, that goes when the process ends; what a killed process could not remove goes before the next render.
 * A folder something still uses is never removed.
 */
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// Short on purpose: a browser puts sockets under it, and macOS allows 104 characters for a socket's path.
const OWN = /^vpr-(\d+)$/;
const REMOTION = 'remotion-webpack-bundle-';
const HOUR = 3600e3;

export type SweepOptions = {now?: number; /** Is this process running? */ alive?: (pid: number) => boolean; /** Every running command line; undefined when the system cannot say. */ commands?: () => string | undefined};

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };
const commands = () => {
  const ps = ['/bin/ps', '/usr/bin/ps'].find((f) => existsSync(f));
  const r = ps ? spawnSync(ps, ['-axww', '-o', 'command='], {encoding: 'utf8', timeout: 5000, maxBuffer: 1 << 25}) : undefined;
  return r?.status === 0 ? r.stdout : undefined;
};

/**
 * Remove what dead renders left in `dir`: a vp folder whose process is gone and that no running command names (a render
 * can outlive the vp that started it), and copies Remotion left when it was run without vp, once a day old and only
 * while nothing renders. When the running commands cannot be read, only vp folders over a day old go.
 */
export const sweepRenders = (dir = tmpdir(), o: SweepOptions = {}): number => {
  const now = o.now ?? Date.now(), isAlive = o.alive ?? alive;
  let names: string[], removed = 0, seen: {all?: string} | undefined;
  try { names = readdirSync(dir).filter((f) => OWN.test(f) || f.startsWith(REMOTION)); } catch { return 0; }
  const running = () => (seen ??= {all: (o.commands ?? commands)()}).all;
  for (const f of names) {
    const p = join(dir, f);
    try {
      const age = now - statSync(p).mtimeMs, pid = Number(OWN.exec(f)?.[1]);
      const free = pid
        // Ten minutes: a render left behind may still be copying, before its browser (which names the folder) starts.
        ? !isAlive(pid) && (running() === undefined ? age > 24 * HOUR : age > HOUR / 6 && !running()!.includes(f))
        : age > 24 * HOUR && running() !== undefined && !/remotion[^\n]*\b(render|still|compositions)\b|chrome-headless-shell/i.test(running()!);
      if (free) { rmSync(p, {recursive: true, force: true}); removed++; }
    } catch { /* another process removed it */ }
  }
  return removed;
};

let own: string | undefined;
/** Give this process, and the renders it starts, a temp folder of their own. Call before anything renders or bundles. */
export const ownRenderTmp = (): string => {
  if (own) return own;
  const base = tmpdir();
  sweepRenders(base);
  own = join(base, `vpr-${process.pid}`);
  mkdirSync(own, {recursive: true});
  for (const k of ['TMPDIR', 'TMP', 'TEMP']) process.env[k] = own;
  process.once('exit', () => {
    // One by one, the bundle included: after a failure the browser is still closing and writes its profile again, which
    // stops a removal of the whole folder. What stays (about 1 MB) goes with the next render's sweep.
    for (const p of [...readdirSync(own!).map((f) => join(own!, f)), own!]) try { rmSync(p, {recursive: true, force: true}); } catch { /* still written to */ }
  });
  return own;
};
