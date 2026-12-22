/**
 * vp harness-step topic|facts|story|shots|look|scenes|review|publish|shorts <slug>
 * The harness (channel.yaml explainer.harness): runs one step through packages/harness on the video's lead
 * (the lead kept in the studio chat, else explainer.chat). The harness writes the options and stops; the owner picks in
 * the studio. Started by the studio as a job; refused inside an agent's run.
 */
import {existsSync, readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {loadChannel} from './channel';
import {harnessFor, harnessVp} from './harness-attach';
import {harnessArgv, harnessEnv, HARNESS_STEPS, isHarnessStep, type HarnessStep} from '../src/explainer/harness-step';

const die = (m: string): never => { console.error(`vp harness-step: ${m}`); process.exit(1); };
const [arg, slug] = process.argv.slice(2);
if (!isHarnessStep(arg) || !slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) die(`usage: vp harness-step ${HARNESS_STEPS.join('|')} <slug>`);
const step = arg as HarnessStep;
const ch = loadChannel();
const h = ch.explainer.harness;
if (!h) die('the harness is off for this channel (channel.yaml explainer.harness)');
if (!h!.steps.includes(step)) die(`${step} is not on in explainer.harness.steps (${h!.steps.join(', ')})`);
const ROOT = process.cwd();
if (!existsSync(join(ROOT, ch.paths.videos, slug))) die(`no video ${slug}`);
let lead: string = ch.explainer.chat;
try { const s = JSON.parse(readFileSync(join(ROOT, ch.paths.out, 'studio', 'chat', `${slug}.json`), 'utf8')); if (typeof s.lead === 'string' && s.lead) lead = s.lead; } catch { /* no chat yet: the channel's lead */ }
const v = harnessVp();
if (!v.vp) die(v.why ?? 'no vp');
const vp = v.vp!;
const cmd = harnessFor(h!.cmd);
if (!cmd) die('the harness is not part of this install of vp');
let argv: string[] = [];
try { argv = harnessArgv({cmd: cmd!, step, slug, lead, channel: ROOT, vp}); } catch (e) { die((e as Error).message); }
console.log(`harness ${step} on ${lead}: ${argv.join(' ')}`);
// The engine's raw event stream stays out of the job log (the lead reads its end); the harness's own lines and the
// trace say what happened.
const r = spawnSync(argv[0], argv.slice(1), {cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], env: {...process.env, ...harnessEnv(h!)}});
if (r.error) die(`could not start the harness (${argv[0]}): ${r.error.message}`);
process.exit(r.status ?? 1);
