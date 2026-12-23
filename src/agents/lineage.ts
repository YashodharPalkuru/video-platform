/**
 * Who is really asking? VP_AGENT_RUN marks an agent's run, but a command can start a child without it, and the studio's
 * address answers anything on this computer. So the studio also notes the process id of every agent it starts, and
 * a paid or outward command (cli/vp.ts) or a write to the studio (cli/studio/server.ts) is refused when it descends from one.
 *
 * Limits, on purpose: a process that outlives its agent loses its parents and is no longer recognised, and an agent
 * can still read files this user can read. Only a sandbox around the agent closes those. macOS and Linux; elsewhere
 * nothing is recognised and VP_AGENT_RUN alone decides. Node-only.
 */
import {execFile, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {userInfo} from 'node:os';
import {join} from 'node:path';

// The account's home, not $HOME: a command cannot point the check at an empty folder.
const DIR = join(userInfo().homedir, '.cache', 'video-platform', 'agent-runs');
/** The system's own tool, by its full path: a short PATH does not hide it, and nothing on PATH can stand in for it. */
const tool = (name: string) => ['/bin', '/usr/bin', '/usr/sbin'].map((d) => join(d, name)).find((f) => existsSync(f)) ?? name;
const PS = tool('ps'), LSOF = tool('lsof');
const PS_ENV = {...process.env, LC_ALL: 'C'};

type Proc = {ppid: number; started: string};
const parsePs = (out: string) => new Map(out.split('\n').flatMap((l): [number, Proc][] => {
  const m = /^\s*(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(l);
  return m ? [[Number(m[1]), {ppid: Number(m[2]), started: m[3]}]] : [];
}));
const psAll = (): Map<number, Proc> => {
  if (process.platform === 'win32') return new Map();
  const r = spawnSync(PS, ['-axo', 'pid=,ppid=,lstart='], {encoding: 'utf8', timeout: 5000, env: PS_ENV, maxBuffer: 1 << 24});
  return r.status === 0 ? parsePs(r.stdout) : new Map();
};
const startedOf = (pid: number) => {
  const r = spawnSync(PS, ['-o', 'lstart=', '-p', String(pid)], {encoding: 'utf8', timeout: 5000, env: PS_ENV});
  return r.status === 0 ? r.stdout.trim() : '';
};

/** Note a process as an agent (with its start time, since ids are reused). Call the result when it ends. */
export const markAgent = (pid: number | undefined): (() => void) => {
  if (!pid || process.platform === 'win32') return () => {};
  const f = join(DIR, String(pid));
  try {
    const started = startedOf(pid);
    if (!started) return () => {}; // it ended already
    mkdirSync(DIR, {recursive: true, mode: 0o700});
    writeFileSync(f, started, {mode: 0o600});
  } catch { return () => {}; /* VP_AGENT_RUN still marks it */ }
  return () => rmSync(f, {force: true});
};
/** This process does an agent's work until it ends (vp harness-step, the auditors, the image painter). */
export const markSelf = () => { const done = markAgent(process.pid); process.once('exit', done); };

const marked = () => { try { return readdirSync(DIR).filter((x) => /^\d+$/.test(x)); } catch { return []; } };
/** Is any agent noted on this computer? Cheap: most owner clicks stop here. */
export const agentsRunning = () => marked().length > 0;

/** Does this process descend from (or is it) an agent the studio started? */
export const fromAgent = (pid: number): boolean => {
  const ids = marked();
  if (!ids.length) return false;
  const procs = psAll();
  if (!procs.size) return true; // agents are at work and the process list cannot be read (a sandbox): refuse
  const agents = new Set<number>();
  for (const id of ids) {
    const f = join(DIR, id);
    let started = '';
    try { started = readFileSync(f, 'utf8').trim(); } catch { continue; }
    if (procs.get(Number(id))?.started === started) agents.add(Number(id));
    else rmSync(f, {force: true}); // the agent ended without saying so (a crash), or its id belongs to someone else now
  }
  const seen = new Set<number>();
  for (let p: number | undefined = pid; p && p > 1 && !seen.has(p); p = procs.get(p)?.ppid) { if (agents.has(p)) return true; seen.add(p); }
  return false;
};

/** The process on this computer holding the other end of a local connection (its own port), when it can be read. */
export const processOnPort = (port: number) => new Promise<number | undefined>((ok) => {
  if (!Number.isInteger(port) || port <= 0) return ok(undefined);
  execFile(LSOF, ['-nP', `-iTCP:${port}`, '-Fpn'], {timeout: 5000}, (_e, out) => { // lsof exits 1 on harmless warnings
    let pid: number | undefined;
    for (const l of String(out ?? '').split('\n')) {
      if (l[0] === 'p') pid = Number(l.slice(1));
      else if (l[0] === 'n' && new RegExp(`:${port}->`).test(l)) return ok(pid);
    }
    ok(undefined);
  });
});
