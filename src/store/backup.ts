/**
 * Encrypted, off-site backup of the store (docs/store.md "Backup"): restic, with the repository in the Google Drive for
 * Desktop folder (My Drive/StudioData-backup), which Drive uploads. restic encrypts on this computer, so Drive only holds
 * encrypted packs; the password lives only in the macOS Keychain (item "vp-studio-backup"), never in the store, a file,
 * git or a log. VP_BACKUP_REPO points it at any other restic repository (a disk, rclone:…, s3:…).
 *
 *   What:      db/, blobs/, store.json, ROLLBACK.md and the workspace settings people make (settings/workspace.yaml,
 *              settings/templates, settings/memory). Not settings/.studio (tools and API keys, reinstalled from the Setup page), not
 *              settings/.vp-studio (the remote sign-in token), not logs, not ~/StudioCache (made again from the store).
 *   When:      daily at 02:00 (launchd; a run missed while the Mac slept runs when it wakes), or `vp store backup`.
 *   Keep:      7 daily, 4 weekly, 12 monthly; pruned on Sundays (prune rewrites packs: once a week is enough).
 */
import {spawnSync, type SpawnSyncReturns} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';

export const BACKUP_LABEL = 'com.video-platform.backup';
export const KEYCHAIN_SERVICE = 'vp-studio-backup';
export const REPO_FOLDER = 'StudioData-backup';
/** Google Drive for Desktop's "My Drive" folder (~/Library/CloudStorage/GoogleDrive-<account>/My Drive), if signed in. */
export const driveFolder = (home = homedir()): string | null => {
  const cs = join(home, 'Library', 'CloudStorage');
  let names: string[] = [];
  try { names = readdirSync(cs).filter((n) => n.startsWith('GoogleDrive-')).sort(); } catch { return null; }
  for (const n of names) for (const my of ['My Drive', 'Mon Drive', 'Meine Ablage']) if (existsSync(join(cs, n, my))) return join(cs, n, my);
  return null;
};
/** Where the backup goes: VP_BACKUP_REPO, else My Drive/StudioData-backup in Google Drive for Desktop. */
export const backupRepo = (env: NodeJS.ProcessEnv = process.env, home = homedir()) => {
  const r = env.VP_BACKUP_REPO || env.RESTIC_REPOSITORY;
  if (r) return r;
  const d = driveFolder(home);
  if (!d) throw new Error('Google Drive for Desktop is not signed in (no ~/Library/CloudStorage/GoogleDrive-*/My Drive): sign in, or set VP_BACKUP_REPO');
  return join(d, REPO_FOLDER);
};
export const INCLUDE = ['db', 'blobs', 'store.json', 'ROLLBACK.md', 'settings/workspace.yaml', 'settings/templates', 'settings/memory'];
export const KEEP = {daily: 7, weekly: 4, monthly: 12};

export type Run = (cmd: string, args: string[], o?: {cwd?: string; env?: NodeJS.ProcessEnv}) => {status: number | null; stdout: string; stderr: string};
export const run: Run = (cmd, args, o = {}) => {
  const r: SpawnSyncReturns<string> = spawnSync(cmd, args, {cwd: o.cwd, env: o.env, encoding: 'utf8', maxBuffer: 64 << 20});
  return {status: r.error ? 127 : r.status, stdout: r.stdout ?? '', stderr: r.error ? r.error.message : r.stderr ?? ''};
};

/** restic's environment: the repository and how to read the password (Keychain on macOS; elsewhere the caller's own). */
export const resticEnv = (env: NodeJS.ProcessEnv = process.env, os = process.platform, home = homedir()): NodeJS.ProcessEnv => {
  const e: NodeJS.ProcessEnv = {...env, RESTIC_REPOSITORY: backupRepo(env, home)};
  if (!e.RESTIC_PASSWORD && !e.RESTIC_PASSWORD_FILE && !e.RESTIC_PASSWORD_COMMAND) {
    if (os !== 'darwin') throw new Error('set RESTIC_PASSWORD_COMMAND (or RESTIC_PASSWORD_FILE) for the backup password');
    e.RESTIC_PASSWORD_COMMAND = `security find-generic-password -s ${KEYCHAIN_SERVICE} -w`;
  }
  return e;
};

/** The paths to back up that exist in this store (relative to it). */
export const backupPaths = (root: string) => INCLUDE.filter((p) => existsSync(join(root, p)));

export const backupArgs = (root: string) => ['backup', '--json', '--tag', 'vp-studio', '--host', 'studio', ...backupPaths(root)];
export const forgetArgs = () => ['forget', '--tag', 'vp-studio', '--keep-daily', String(KEEP.daily), '--keep-weekly', String(KEEP.weekly), '--keep-monthly', String(KEEP.monthly), '--prune'];
/** Prune on Sundays (local time) or when asked. */
export const pruneDue = (now = new Date(), force = false) => force || now.getDay() === 0;

/** restic backup --json ends with a "summary" message. */
export type Summary = {snapshot_id?: string; files_new?: number; files_changed?: number; files_unmodified?: number; data_added?: number; total_bytes_processed?: number; total_duration?: number};
export const parseSummary = (out: string): Summary | null => {
  for (const line of out.trim().split('\n').reverse()) {
    try { const j = JSON.parse(line); if (j.message_type === 'summary') return j as Summary; } catch { /* progress text */ }
  }
  return null;
};

export const stateFile = (env: NodeJS.ProcessEnv = process.env) => join(env.VP_CONFIG_DIR || join(homedir(), '.config', 'video-platform'), 'backup.json');
/** lastOk: when a backup last succeeded, kept through the failures after it. */
export type BackupState = {at: string; ok: boolean; lastOk?: string; snapshot?: string; added?: number; files?: number; seconds?: number; pruned?: boolean; error?: string};
export const readState = (f = stateFile()): BackupState | null => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const writeState = (s: BackupState, f = stateFile()) => { mkdirSync(join(f, '..'), {recursive: true}); writeFileSync(f, `${JSON.stringify(s, null, 2)}\n`); };

/** A daily backup this old has been missed (a Mac asleep at 02:00 backs up when it wakes). */
const LATE_MS = 50 * 3600_000;
/** What the studio warns about: the last backup failed, or the daily one has not run for two days. Undefined: all is well, or no backup is set up here. */
export const backupProblem = (s: BackupState | null, daily: boolean, now = Date.now()): {error?: string; at?: string; lastOk?: string} | undefined => {
  if (!s) return undefined;
  const lastOk = s.ok ? s.at : s.lastOk;
  if (!s.ok) return {error: s.error ?? 'unknown reason', at: s.at, ...(lastOk ? {lastOk} : {})};
  return daily && now - Date.parse(s.at) > LATE_MS ? {lastOk} : undefined;
};

/**
 * macOS answers EDEADLK when a file is only in the cloud and this process may not fetch it (Apple TN3150). A scheduled
 * job starts that way unless its plist says MaterializeDatalessFiles, and no waiting helps.
 */
const cloudOnly = (r: {stderr: string; stdout: string}) => (/resource deadlock avoided/i.test(r.stderr || r.stdout) ? ' (Google Drive keeps this file online only and the scheduled job may not fetch it: run `vp store backup schedule` once, which allows it)' : '');
/** restic's error output without anything that could be a secret (it never prints the password; keep it short). */
const errOf = (r: {stderr: string; stdout: string}) => (r.stderr || r.stdout).trim().split('\n').slice(-3).join(' ').slice(0, 400) + cloudOnly(r);

/** restic says the repository is not there (exit 10 since restic 0.17; older ones only say it). */
export const repoMissing = (r: {status: number | null; stderr: string; stdout: string}) =>
  r.status === 10 || /repository does not exist|Is there a repository at the following location/i.test(r.stderr || r.stdout);
/** Google Drive for Desktop is still fetching the file restic asked for: it passes by itself, but can take a while. */
export const driveBusy = (r: {stderr: string; stdout: string}) => /resource temporarily unavailable|resource busy|operation timed out|interrupted system call/i.test(r.stderr || r.stdout);
/** The waits before each next try: any trouble opening the repository, and (longer, about 40 minutes) a busy Drive at any step. */
const OPEN_WAITS_MS = [30_000, 30_000, 30_000], BUSY_WAITS_MS = [30_000, 60_000, 180_000, 300_000, 600_000, 1_200_000];
const sleep = (ms: number) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };

/** A repository that is a folder on this computer (a Drive for Desktop folder, a disk), not rclone:, s3:, sftp:, … */
export const localRepo = (repo: string | undefined) => !!repo && !/^[a-z0-9]+:(?![\\/])/i.test(repo);
/** The folder already has files in it: restic not seeing a repository there is a read problem, never a reason to create one. */
const folderHasFiles = (dir: string) => { try { return readdirSync(dir).some((n) => !n.startsWith('.')); } catch { return false; } };

/**
 * Nights with no snapshot, over the last `days` days (local dates, YYYY-MM-DD, oldest first). Counts only from the day
 * of the first snapshot, and today only once the 02:00 run (plus an hour) has passed.
 */
export const missedNights = (times: Date[], now = new Date(), days = 7): string[] => {
  if (!times.length) return [];
  const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const have = new Set(times.map(day)), first = day(new Date(Math.min(...times.map((t) => t.getTime()))));
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    if (i === 0 && now.getHours() < 3) continue;
    const k = day(d);
    if (k >= first && !have.has(k)) out.push(k);
  }
  return out;
};

/** One backup: back up, prune when due; create the repository only with `init` (first setup). Writes the result for `status`. */
export const backupNow = (root: string, o: {run?: Run; env?: NodeJS.ProcessEnv; now?: Date; prune?: boolean; init?: boolean; state?: string; wait?: (ms: number) => void; say?: (line: string) => void} = {}): BackupState => {
  const r = o.run ?? run, now = o.now ?? new Date(), at = now.toISOString();
  const before = readState(o.state), lastOk = before?.ok ? before.at : before?.lastOk;
  const done = (s: BackupState) => { const good = s.snapshot ? at : lastOk, x = s.ok || !good ? s : {...s, lastOk: good}; writeState(x, o.state); return x; };
  /** One restic command, tried again while Google Drive is busy; `waits` is for any other failure `again` accepts. */
  const patient = (args: string[], where: {cwd?: string}, waits: number[] = [], again: (x: ReturnType<Run>) => boolean = () => false) => {
    let x = r('restic', args, {...where, env});
    for (let i = 0; x.status !== 0; i++) {
      const ms = driveBusy(x) ? BUSY_WAITS_MS[i] : again(x) ? waits[i] : undefined;
      if (ms === undefined) break;
      o.say?.(`${driveBusy(x) ? 'Google Drive is busy' : 'the backup folder did not open'}: trying again in ${ms < 60_000 ? `${ms / 1000} seconds` : `${ms / 60_000} min`}`);
      (o.wait ?? sleep)(ms);
      x = r('restic', args, {...where, env});
    }
    return x;
  };
  let env: NodeJS.ProcessEnv;
  try { env = resticEnv(o.env); } catch (e) { return done({at, ok: false, error: (e as Error).message}); }
  if (!backupPaths(root).includes('db')) return done({at, ok: false, error: `no store at ${root}`});
  // Open the repository. Only a repository that is not there yet is created: any other failure (Google Drive still
  // waking after sleep, the Keychain locked, no permission to the folder) is tried again, then reported as itself.
  // `restic init` over a repository that is there only fails with "config file already exists", which hid the cause.
  // A missing repository is created only on first setup (`vp store backup init`), and never in a folder that already
  // has files: there "missing" means Drive has not given restic the files yet, so it is tried again like any other failure.
  const repo = env.RESTIC_REPOSITORY, existing = localRepo(repo) && folderHasFiles(repo!);
  const open = patient(['cat', 'config'], {}, OPEN_WAITS_MS, (x) => existing || !repoMissing(x));
  if (open.status !== 0) {
    if (!repoMissing(open)) return done({at, ok: false, error: `could not open the backup repository: ${errOf(open)}`});
    if (existing) return done({at, ok: false, error: `the backup folder ${repo} has files, but restic could not read its repository (not creating a new one over it): ${errOf(open)}`});
    if (!o.init) return done({at, ok: false, error: `there is no backup repository at ${repo} yet: run \`vp store backup init\` once to create it`});
    const init = r('restic', ['init'], {env});
    if (init.status !== 0) return done({at, ok: false, error: `could not create the backup repository: ${errOf(init)}`});
  }
  const t0 = Date.now();
  const b = patient(backupArgs(root), {cwd: root});
  const sum = parseSummary(b.stdout);
  if (b.status !== 0 || !sum) return done({at, ok: false, error: `backup failed: ${errOf(b)}`});
  let pruned = false;
  if (pruneDue(now, o.prune)) {
    const f = patient(forgetArgs(), {});
    if (f.status !== 0) return done({at, ok: false, snapshot: sum.snapshot_id, error: `backed up, but pruning failed: ${errOf(f)}`});
    pruned = true;
  }
  return done({at, ok: true, snapshot: sum.snapshot_id, added: sum.data_added ?? 0, files: (sum.files_new ?? 0) + (sum.files_changed ?? 0) + (sum.files_unmodified ?? 0),
    seconds: Math.round((Date.now() - t0) / 1000), ...(pruned ? {pruned} : {})});
};

/** launchd agent: daily at 02:00; launchd runs a missed calendar job when the Mac wakes. It may fetch files Google Drive keeps online only. */
export const backupPlist = (o: {node: string; vp: string; storeDir: string; log: string; path?: string}) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${BACKUP_LABEL}</string>
  <key>ProgramArguments</key>
  <array><string>${esc(o.node)}</string><string>${esc(o.vp)}</string><string>store</string><string>backup</string></array>
  <key>EnvironmentVariables</key>
  <dict><key>VP_STORE_DIR</key><string>${esc(o.storeDir)}</string><key>PATH</key><string>${esc(o.path ?? '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin')}</string></dict>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>2</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>${esc(o.log)}</string>
  <key>StandardErrorPath</key><string>${esc(o.log)}</string>
  <key>LowPriorityIO</key><true/>
  <key>MaterializeDatalessFiles</key><true/>
  <key>Nice</key><integer>10</integer>
</dict>
</plist>
`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const backupPlistFile = () => join(homedir(), 'Library', 'LaunchAgents', `${BACKUP_LABEL}.plist`);
