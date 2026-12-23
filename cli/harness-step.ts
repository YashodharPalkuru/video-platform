/**
 * vp harness-step topic|facts|story|shots|look|scenes|review|publish|shorts <slug> [--note "<the owner's words>"]
 * The harness (channel.yaml explainer.harness): runs one step through packages/harness on the video's lead
 * (the lead kept in the studio chat, else explainer.chat). The harness writes the options and stops; the owner picks in
 * the studio. A step whose earlier files are missing does not start. Started by the studio as a job; refused inside an agent's run.
 */
import {existsSync, readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {markSelf} from '../src/agents/lineage';
import {loadChannel} from './channel';
import {harnessFor, harnessVp} from './harness-attach';
import {explainerFiles} from '../src/explainer/files';
import {harnessArgv, harnessEnv, HARNESS_STEPS, isHarnessStep, missingBefore, type HarnessStep} from '../src/explainer/harness-step';

const die = (m: string): never => { console.error(`vp harness-step: ${m}`); process.exit(1); };
const args = process.argv.slice(2), n = args.indexOf('--note'), note = n >= 0 ? args.splice(n, 2)[1]?.trim() : undefined;
const [arg, slug] = args;
if (!isHarnessStep(arg) || !slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) die(`usage: vp harness-step ${HARNESS_STEPS.join('|')} <slug>`);
const step = arg as HarnessStep;
const ch = loadChannel();
const h = ch.explainer.harness;
if (!h) die('the harness is off for this channel (channel.yaml explainer.harness)');
if (!h!.steps.includes(step)) die(`${step} is not on in explainer.harness.steps (${h!.steps.join(', ')})`);
const ROOT = process.cwd();
if (!existsSync(join(ROOT, ch.paths.videos, slug))) die(`no video ${slug}`);
const files = explainerFiles(ch.paths.videos, ch.paths.out, slug, ch.baseLanguage);
const skip = [files.style, files.format].flatMap((p) => { try { const s = JSON.parse(readFileSync(join(ROOT, p), 'utf8')).skip; return Array.isArray(s) ? s as string[] : []; } catch { return []; } });
const missing = missingBefore(step, files, (p) => existsSync(join(ROOT, p)), skip);
if (missing.length) die(`${step} cannot start yet: do ${missing.map((m) => `the ${m.step} step (${m.file} is missing)`).join(' and ')} first`);
let lead: string = ch.explainer.chat;
try { const s = JSON.parse(readFileSync(join(ROOT, ch.paths.out, 'studio', 'chat', `${slug}.json`), 'utf8')); if (typeof s.lead === 'string' && s.lead) lead = s.lead; } catch { /* no chat yet: the channel's lead */ }
const v = harnessVp();
if (!v.vp) die(v.why ?? 'no vp');
const vp = v.vp!;
const cmd = harnessFor(h!.cmd);
if (!cmd) die('the harness is not part of this install of vp');
let argv: string[] = [];
try { argv = harnessArgv({cmd: cmd!, step, slug, lead, channel: ROOT, vp, note}); } catch (e) { die((e as Error).message); }
console.log(`harness ${step} on ${lead}: ${argv.join(' ')}`);
markSelf(); // everything under this process is the engine's work: nothing in it may spend or publish
// The engine's raw event stream stays out of the job log (the lead reads its end); the harness's own lines and the
// trace say what happened.
const r = spawnSync(argv[0], argv.slice(1), {cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], env: {...process.env, ...harnessEnv(h!)}});
if (r.error) die(`could not start the harness (${argv[0]}): ${r.error.message}`);
process.exit(r.status ?? 1);
