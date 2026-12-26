import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {backupNow, backupProblem, localRepo, missedNights, backupPaths, backupPlist, backupRepo, driveFolder, forgetArgs, parseSummary, pruneDue, readState, resticEnv, type Run} from '../src/store/backup';

const store = () => {
  const d = mkdtempSync(join(tmpdir(), 'vp-bk-'));
  for (const p of ['db/x', 'blobs/ab', 'settings/templates/t', 'settings/memory/m', 'settings/.studio/bin', 'settings/.vp-studio']) mkdirSync(join(d, p), {recursive: true});
  writeFileSync(join(d, 'store.json'), '{}'); writeFileSync(join(d, 'settings/workspace.yaml'), 'version: 1\n');
  writeFileSync(join(d, 'settings/.studio/keys.env'), 'SECRET=1'); writeFileSync(join(d, 'settings/.vp-studio/remote.json'), '{}');
  return d;
};

test('backup: what goes in (store + settings people make) and what stays out (tools, keys, sign-in token)', () => {
  const d = store();
  try {
    assert.deepEqual(backupPaths(d), ['db', 'blobs', 'store.json', 'settings/workspace.yaml', 'settings/templates', 'settings/memory']);
  } finally { rmSync(d, {recursive: true, force: true}); }
});

test('backup: the password comes from the Keychain on macOS, never from a file the platform writes', () => {
  const home = mkdtempSync(join(tmpdir(), 'vp-home-'));
  assert.equal(driveFolder(home), null);
  assert.throws(() => backupRepo({}, home), /Google Drive for Desktop is not signed in/);
  mkdirSync(join(home, 'Library/CloudStorage/GoogleDrive-me@example.com/My Drive'), {recursive: true});
  const e = resticEnv({}, 'darwin', home);
  assert.equal(e.RESTIC_REPOSITORY, join(home, 'Library/CloudStorage/GoogleDrive-me@example.com/My Drive/StudioData-backup'));
  rmSync(home, {recursive: true, force: true});
  assert.equal(e.RESTIC_PASSWORD_COMMAND, 'security find-generic-password -s vp-studio-backup -w');
  assert.equal(resticEnv({VP_BACKUP_REPO: '/x', RESTIC_PASSWORD_FILE: '/p'}, 'linux').RESTIC_REPOSITORY, '/x');
  assert.throws(() => resticEnv({VP_BACKUP_REPO: '/x'}, 'linux'), /RESTIC_PASSWORD_COMMAND/);
});

test('backup: first setup (init) creates the repository, backs up, prunes on Sundays only, records the result', () => {
  const d = store(), state = join(d, 'state.json');
  const calls: string[][] = [];
  let made = false;
  const run: Run = (_c, args) => {
    calls.push(args);
    if (args[0] === 'cat') return {status: made ? 0 : 10, stdout: '', stderr: 'Fatal: repository does not exist: unable to open config file'};
    if (args[0] === 'init') { made = true; return {status: 0, stdout: '', stderr: ''}; }
    if (args[0] === 'backup') return {status: 0, stdout: '{"message_type":"status"}\n{"message_type":"summary","snapshot_id":"abc123","files_new":3,"files_unmodified":2,"data_added":2048}\n', stderr: ''};
    return {status: 0, stdout: '', stderr: ''};
  };
  try {
    const wed = new Date(2026, 11, 16, 2, 0);
    const plain = backupNow(d, {run, env: {RESTIC_PASSWORD: 'x', VP_BACKUP_REPO: '/repo'}, now: wed, state});
    assert.equal(plain.ok, false, 'a nightly run never creates a repository');
    assert.match(plain.error!, /run `vp store backup init` once/);
    assert.ok(!calls.some((c) => c[0] === 'init'));
    calls.length = 0;
    const r = backupNow(d, {run, env: {RESTIC_PASSWORD: 'x', VP_BACKUP_REPO: '/repo'}, now: wed, state, init: true});
    assert.ok(r.ok, r.error);
    assert.equal(r.snapshot, 'abc123'); assert.equal(r.files, 5); assert.equal(r.added, 2048);
    assert.deepEqual(calls.map((c) => c[0]), ['cat', 'init', 'backup'], 'no prune midweek');
    assert.ok(calls[2].includes('settings/workspace.yaml') && !calls[2].some((a) => a.includes('.studio')));
    assert.equal(readState(state)!.snapshot, 'abc123');
    calls.length = 0;
    backupNow(d, {run, env: {RESTIC_PASSWORD: 'x', VP_BACKUP_REPO: '/repo'}, now: new Date(2026, 11, 20, 2, 0), state});
    assert.deepEqual(calls.map((c) => c[0]), ['cat', 'backup', 'forget'], 'Sunday: prune; the repository exists now');
    assert.deepEqual(forgetArgs().slice(-7), ['--keep-daily', '7', '--keep-weekly', '4', '--keep-monthly', '12', '--prune']);
  } finally { rmSync(d, {recursive: true, force: true}); }
});

test('backup: a failure is recorded with restic\'s message, not thrown', () => {
  const d = store(), state = join(d, 'state.json');
  const run: Run = (_c, args) => args[0] === 'cat' ? {status: 0, stdout: '', stderr: ''} : {status: 1, stdout: '', stderr: 'Fatal: unable to open repository: token expired'};
  try {
    const r = backupNow(d, {run, env: {RESTIC_PASSWORD: 'x', VP_BACKUP_REPO: '/repo'}, now: new Date(2026, 11, 16), state});
    assert.equal(r.ok, false);
    assert.match(r.error!, /backup failed: Fatal: unable to open repository: token expired/);
    assert.equal(backupNow(join(d, 'nope'), {run, env: {RESTIC_PASSWORD: 'x', VP_BACKUP_REPO: '/repo'}, state}).ok, false);
  } finally { rmSync(d, {recursive: true, force: true}); }
});

test('backup: summary parsing, prune day, the daily launchd job', () => {
  assert.equal(parseSummary('noise\n{"message_type":"summary","snapshot_id":"s1"}')!.snapshot_id, 's1');
  assert.equal(parseSummary('no summary'), null);
  assert.ok(pruneDue(new Date(2026, 11, 20)) && !pruneDue(new Date(2026, 11, 16)) && pruneDue(new Date(2026, 11, 16), true));
  const p = backupPlist({node: '/n', vp: '/v/cli/vp.mjs', storeDir: '/Users/a/StudioData', log: '/l'});
  assert.match(p, /<string>store<\/string><string>backup<\/string>/);
  assert.match(p, /<key>Hour<\/key><integer>2<\/integer>/);
  assert.doesNotMatch(p, /PASSWORD/);
  assert.match(p, /<key>MaterializeDatalessFiles<\/key><true\/>/, 'the nightly job may fetch what Drive keeps online only');
});

test('backup: a repository that is there but cannot be opened is retried and reported, never re-created', () => {
  const d = store(), state = join(d, 'state.json');
  const calls: string[] = [];
  let waits = 0, cats = 0;
  const flaky = (failures: number): Run => (_c, args) => {
    calls.push(args[0]);
    if (args[0] === 'cat') return ++cats <= failures ? {status: 1, stdout: '', stderr: 'Fatal: unable to open config file: operation not permitted'} : {status: 0, stdout: '', stderr: ''};
    if (args[0] === 'backup') return {status: 0, stdout: '{"message_type":"summary","snapshot_id":"s1"}\n', stderr: ''};
    return {status: 0, stdout: '', stderr: ''};
  };
  const env = {RESTIC_PASSWORD: 'x', VP_BACKUP_REPO: '/repo'}, now = new Date(2026, 11, 16, 2, 0), wait = () => { waits++; };
  try {
    // Drive still waking: the second try opens it.
    const ok = backupNow(d, {run: flaky(1), env, now, state, wait});
    assert.ok(ok.ok, ok.error); assert.equal(waits, 1); assert.deepEqual(calls, ['cat', 'cat', 'backup']);
    // Never opens: the real reason, and no `restic init` over the existing repository.
    calls.length = 0; waits = 0; cats = 0;
    const bad = backupNow(d, {run: flaky(99), env, now, state, wait});
    assert.equal(bad.ok, false); assert.equal(waits, 3);
    assert.ok(!calls.includes('init'), 'an existing repository is never re-created');
    assert.match(bad.error!, /could not open the backup repository: .*operation not permitted/);
  } finally { rmSync(d, {recursive: true, force: true}); }
});

test('backup: a busy Google Drive is waited for, at every step; the last good backup is kept through a failure', () => {
  const d = store(), state = join(d, 'state.json'), env = {RESTIC_PASSWORD: 'x', VP_BACKUP_REPO: '/repo'};
  let left = 0;
  const waits: number[] = [], says: string[] = [];
  const run: Run = (_c, args) => args[0] === 'backup'
    ? left-- > 0 ? {status: 1, stdout: '', stderr: 'Fatal: Load(<key/1>): read /repo/keys/1: operation timed out'} : {status: 0, stdout: '{"message_type":"summary","snapshot_id":"s1"}\n', stderr: ''}
    : {status: 0, stdout: '', stderr: ''};
  const go = (busy: number, now: Date) => { left = busy; waits.length = 0; return backupNow(d, {run, env, now, state, wait: (ms) => waits.push(ms), say: (l) => says.push(l)}); };
  try {
    const good = new Date(2026, 11, 16, 2, 0);
    assert.ok(go(3, good).ok);
    assert.deepEqual(waits, [30_000, 60_000, 180_000]);
    assert.match(says[1], /Google Drive is busy: trying again in 1 min/);
    const bad = go(99, new Date(2026, 11, 17, 2, 0));
    assert.equal(waits.length, 6, 'it gives up after about 40 minutes');
    assert.equal(bad.lastOk, good.toISOString());
    assert.equal(go(99, new Date(2026, 11, 18, 2, 0)).lastOk, good.toISOString(), 'and through the next failure');
  } finally { rmSync(d, {recursive: true, force: true}); }
});

test('backup: the studio warns when it failed, or when the daily one stopped', () => {
  const at = '2026-12-22T02:00:00.000Z', now = Date.parse('2026-12-23T12:00:00Z');
  assert.equal(backupProblem(null, true, now), undefined, 'no backup set up here');
  assert.equal(backupProblem({at, ok: true}, true, now), undefined);
  assert.deepEqual(backupProblem({at, ok: true}, true, now + 86400_000), {lastOk: at});
  assert.equal(backupProblem({at, ok: true}, false, now + 86400_000), undefined, 'backed up by hand only');
  assert.deepEqual(backupProblem({at, ok: false, error: 'x', lastOk: at}, false, now), {error: 'x', at, lastOk: at});
});

test('backup: a file Google Drive keeps online only is not waited for: the error says what to do', () => {
  const d = store();
  let waits = 0;
  try {
    const r = backupNow(d, {run: (_c, args) => (args[0] === 'cat' ? {status: 0, stdout: '', stderr: ''} : {status: 1, stdout: '', stderr: 'read /repo/keys/1: resource deadlock avoided'}),
      env: {RESTIC_PASSWORD: 'x', VP_BACKUP_REPO: '/repo'}, now: new Date(2026, 11, 16), state: join(d, 's.json'), wait: () => { waits++; }});
    assert.equal(waits, 0); assert.match(r.error!, /online only.*vp store backup schedule/);
  } finally { rmSync(d, {recursive: true, force: true}); }
});

test('backup: a repository folder that has files is never re-created, even when restic says it is missing (Drive not ready)', () => {
  const d = store(), state = join(d, 'state.json'), repo = join(d, 'repo');
  mkdirSync(join(repo, 'data'), {recursive: true}); writeFileSync(join(repo, 'config'), 'x');
  const calls: string[] = [];
  let cats = 0;
  const run = (missing: number): Run => (_c, args) => {
    calls.push(args[0]);
    if (args[0] === 'cat') return ++cats <= missing ? {status: 10, stdout: '', stderr: 'Fatal: repository does not exist: unable to open config file'} : {status: 0, stdout: '', stderr: ''};
    if (args[0] === 'backup') return {status: 0, stdout: '{"message_type":"summary","snapshot_id":"s1"}\n', stderr: ''};
    return {status: 0, stdout: '', stderr: ''};
  };
  const env = {RESTIC_PASSWORD: 'x', VP_BACKUP_REPO: repo}, now = new Date(2026, 11, 16, 2, 0);
  let waits = 0;
  try {
    const ok = backupNow(d, {run: run(2), env, now, state, wait: () => { waits++; }, init: true});
    assert.ok(ok.ok, ok.error); assert.equal(waits, 2, 'tried again'); assert.deepEqual(calls, ['cat', 'cat', 'cat', 'backup']);
    calls.length = 0; cats = 0; waits = 0;
    const bad = backupNow(d, {run: run(99), env, now, state, wait: () => { waits++; }, init: true});
    assert.equal(bad.ok, false); assert.equal(waits, 3);
    assert.ok(!calls.includes('init'), 'not even with init');
    assert.match(bad.error!, /has files, but restic could not read its repository \(not creating a new one over it\)/);
  } finally { rmSync(d, {recursive: true, force: true}); }
});

test('backup: local folders vs remote repositories', () => {
  assert.ok(localRepo('/Users/a/Library/CloudStorage/GoogleDrive-a/My Drive/StudioData-backup'));
  assert.ok(localRepo('C:\\backup') && localRepo('D:/backup'));
  assert.ok(!localRepo('rclone:studio-gdrive:StudioData-backup') && !localRepo('s3:s3.amazonaws.com/b') && !localRepo('sftp:me@host:/b') && !localRepo(undefined));
});

test('backup: missed nights over the last 7, from the first snapshot on; today only after 03:00', () => {
  const at = (d: number, h = 2) => new Date(2026, 11, d, h, 0);
  const now = at(26, 10);
  // 19 Dec first; 20, 21 and 23 missed (the week of 19-26 Dec).
  const times = [at(19, 20), at(19, 20), at(21, 15), at(22), at(23, 22), at(24), at(25), at(26)];
  assert.deepEqual(missedNights(times, now), ['2026-12-20']);
  assert.deepEqual(missedNights([at(19, 20), at(22), at(24), at(25), at(26)], now), ['2026-12-20', '2026-12-21', '2026-12-23']);
  assert.deepEqual(missedNights([at(25)], at(26, 1)), [], 'before 03:00 today is not missed yet');
  assert.deepEqual(missedNights([at(25)], at(26, 4)), ['2026-12-26']);
  assert.deepEqual(missedNights([], now), [], 'no backups at all: nothing to compare (status says no backup has run)');
});
