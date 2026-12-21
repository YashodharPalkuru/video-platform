/**
 * vp harness-step facts|story|shots <slug>
 * The harness trial (channel.yaml explainer.harness): runs one step through studio-harness on the video's lead
 * (the lead kept in the studio chat, else explainer.chat). The harness writes the options and stops; the owner picks in
 * the studio. Started by the studio as a job; refused inside an agent's run.
 */
import {existsSync, readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadChannel} from './channel';
import {harnessArgv, HARNESS_STEPS, isHarnessStep, type HarnessStep} from '../src/explainer/harness-step';

const die = (m: string): never => { console.error(`vp harness-step: ${m}`); process.exit(1); };
const [arg, slug] = process.argv.slice(2);
if (!isHarnessStep(arg) || !slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) die(`usage: vp harness-step ${HARNESS_STEPS.join('|')} <slug>`);
const step = arg as HarnessStep;
const ch = loadChannel();
const h = ch.explainer.harness;
if (!h) die('the harness trial is off for this channel (channel.yaml explainer.harness)');
if (!h!.steps.includes(step)) die(`${step} is not on in explainer.harness.steps (${h!.steps.join(', ')})`);
const ROOT = process.cwd();
if (!existsSync(join(ROOT, ch.paths.videos, slug))) die(`no video ${slug}`);
let lead: string = ch.explainer.chat;
try { const s = JSON.parse(readFileSync(join(ROOT, ch.paths.out, 'studio', 'chat', `${slug}.json`), 'utf8')); if (typeof s.lead === 'string' && s.lead) lead = s.lead; } catch { /* no chat yet: the channel's lead */ }
// The launcher, from source (cli/) or the package (dist/cli/), as vp helper finds it.
const PLATFORM = [fileURLToPath(new URL('..', import.meta.url)), fileURLToPath(new URL('../..', import.meta.url))].find((d) => existsSync(join(d, 'cli', 'vp.mjs')));
if (!PLATFORM) die('cannot find cli/vp.mjs');
const vp = `${process.execPath} ${join(PLATFORM!, 'cli', 'vp.mjs')}`;
// The harness splits --vp on spaces: say so plainly rather than hand it a broken command.
if (/\s/.test(process.execPath) || /\s/.test(PLATFORM!)) die(`the harness cannot run vp from a path with spaces (${process.execPath}, ${PLATFORM}): move it to a folder without spaces`);
let argv: string[] = [];
try { argv = harnessArgv({cmd: h!.cmd, step, slug, lead, channel: ROOT, vp}); } catch (e) { die((e as Error).message); }
console.log(`harness ${step} on ${lead}: ${argv.join(' ')}`);
const r = spawnSync(argv[0], argv.slice(1), {cwd: ROOT, stdio: 'inherit'});
if (r.error) die(`could not start the harness (${argv[0]}): ${r.error.message}`);
process.exit(r.status ?? 1);
