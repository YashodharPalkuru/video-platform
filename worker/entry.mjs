// vp cloud worker entry (Cloud Run job). Reads the job from VP_JOB_B64 (cli/run-exec.ts), copies the channel from
// the bucket volume, installs the channel's pinned packages, runs `vp <args>`, copies the results back.
// Secrets come from Secret Manager as env vars set on the job (NODE_AUTH_TOKEN for GitHub Packages, voice API keys);
// the channel's .env is never uploaded.
import {spawnSync} from 'node:child_process';
import {createWriteStream, existsSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';

const MOUNT = process.env.VP_WS_MOUNT ?? '/mnt/ws';
const WORK = process.env.VP_WORK ?? '/work/channel';
// Same files as src/run/route.ts SYNC_EXCLUDE: never copied (test/run.test.ts keeps the two lists equal).
const EXCLUDE = ['node_modules/', '.git/', 'out/queue/', '.env', '.env.*', '.DS_Store'];

const job = JSON.parse(Buffer.from(process.env.VP_JOB_B64 ?? '', 'base64').toString('utf8') || '{}');
if (!job.prefix || !Array.isArray(job.args)) { console.error('VP_JOB_B64 is missing or not a job'); process.exit(2); }
// gs://bucket/some/prefix -> /mnt/ws/some/prefix (the job mounts the bucket at MOUNT)
const src = join(MOUNT, job.prefix.replace(/^gs:\/\/[^/]+\/?/, ''));
const logDir = join(WORK, 'out', 'remote-logs');
const step = (label, cmd, args, opts = {}) => {
  console.log(`=== ${new Date().toISOString()} ${label}`);
  const r = spawnSync(cmd, args, {stdio: 'inherit', ...opts});
  console.log(`=== exit ${r.status}`);
  return r.status ?? 1;
};
const rsync = (from, to) => step(`copy ${from} -> ${to}`, 'rsync', ['-a', '--no-owner', '--no-group', ...EXCLUDE.map((e) => `--exclude=${e}`), `${from}/`, `${to}/`]);

if (!existsSync(src)) { console.error(`no channel at ${src}: is the bucket mounted at ${MOUNT}?`); process.exit(2); }
mkdirSync(WORK, {recursive: true});
if (rsync(src, WORK)) process.exit(1);
mkdirSync(logDir, {recursive: true});

if (existsSync(join(WORK, 'package-lock.json')) && step('npm ci (channel packages)', 'npm', ['ci', '--no-audit', '--no-fund'], {cwd: WORK})) process.exit(1);
const vp = existsSync(join(WORK, 'node_modules', '.bin', 'vp')) ? join(WORK, 'node_modules', '.bin', 'vp') : 'vp';

// Run the job; its output also goes to out/remote-logs/<id>.log, which comes back with the results.
console.log(`=== ${new Date().toISOString()} vp ${job.args.join(' ')}`);
const log = createWriteStream(join(logDir, `${job.id ?? 'job'}.log`));
const code = await new Promise((res) => {
  import('node:child_process').then(({spawn}) => {
    const c = spawn(vp, job.args, {cwd: WORK, stdio: ['ignore', 'pipe', 'pipe']});
    for (const s of [c.stdout, c.stderr]) s.on('data', (b) => { process.stdout.write(b); log.write(b); });
    c.on('error', (e) => { log.write(`${e.message}\n`); res(1); });
    c.on('close', (x) => res(x ?? 1));
  });
});
await new Promise((r) => log.end(r));
console.log(`=== exit ${code}`);
const back = rsync(WORK, src);
process.exit(code || back);
