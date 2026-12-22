/**
 * vp harness <command> ...: the studio's agent harness (packages/harness): runs, traces, approvals, jobs, lessons,
 * scores. This passes the command on to it for the channel vp runs in, with this vp for its tool calls.
 */
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {harnessEnv} from '../src/explainer/harness-step';
import {loadChannel} from './channel';
import {builtinHarness, harnessVp} from './harness-attach';

const args = process.argv.slice(2);
const cmd = builtinHarness();
if (!cmd) { console.error('vp harness: the harness is not part of this install; run vp from a video-platform checkout'); process.exit(1); }
const has = (f: string) => args.some((a) => a === f || a.startsWith(`${f}=`));
const own = harnessVp();
const NO_CHANNEL = ['help', '--help', '-h', 'eval', 'policy', 'trace'];
// `policy` and `jobs add` take a vp command line of their own: our flags go right after the harness command.
const flags = !args[0] || NO_CHANNEL.includes(args[0]) ? [] : [...(has('--channel') ? [] : ['--channel', process.cwd()]), ...(has('--vp') || !own.vp ? [] : ['--vp', own.vp])];
// The channel's own store (explainer.harness.store), so this shows the approvals and jobs the studio's leads filed.
const store = flags.length && !process.env.HARNESS_STORE && existsSync('channel.yaml') ? harnessEnv(loadChannel().explainer.harness ?? {}) : {};
const r = spawnSync(cmd[0], [...cmd.slice(1), ...args.slice(0, 1), ...flags, ...args.slice(1)], {stdio: 'inherit', env: {...process.env, ...store}});
if (r.error) { console.error(`vp harness: ${r.error.message}`); process.exit(1); }
process.exit(r.status ?? 1);
