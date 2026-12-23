/**
 * vp helper research|story|critic <slug> "<ask>" [--out <file in the video folder>]
 * Runs the job's helper on the agent Settings names for it and prints the answer (src/explainer/helpers.ts).
 */
import {existsSync, writeFileSync} from 'node:fs';
import {join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {askerFor, type Asker} from './ask';
import {loadChannel} from './channel';
import {helperPrompt, HELPER_JOBS, isHelperJob, type HelperJob} from '../src/explainer/helpers';

const die = (m: string): never => { console.error(`vp helper: ${m}`); process.exit(1); };
const [job, slug, ...rest] = process.argv.slice(2);
const usage = `usage: vp helper ${HELPER_JOBS.join('|')} <slug> "<ask>" [--out <file>]`;
if (!job || !isHelperJob(job) || !slug) die(usage);
const oi = rest.indexOf('--out');
const out = oi >= 0 ? rest[oi + 1] : undefined;
const ask = rest.filter((_, i) => oi < 0 || (i !== oi && i !== oi + 1)).join(' ').trim();
if (!ask) die(usage);

const ROOT = process.cwd();
const PLATFORM = [fileURLToPath(new URL('..', import.meta.url)), fileURLToPath(new URL('../..', import.meta.url))].find((d) => existsSync(join(d, 'cli', 'vp.mjs'))) ?? process.cwd();
const ch = loadChannel();
let helper: Asker;
try { helper = askerFor({job: job as HelperJob, slug, root: ROOT, ch}); } catch (e) { die((e as Error).message); }

const vdir = join(ROOT, ch.paths.videos, slug);
if (out && relative(vdir, resolve(vdir, out)).startsWith('..')) die('--out: a file inside the video folder');
console.error(`${job} helper on ${helper!.label}…`);
const answer = await helper!.ask(helperPrompt({job: job as HelperJob, slug, videosDir: ch.paths.videos, platform: PLATFORM, ask}), {addDirs: [PLATFORM]}).catch((err) => die((err as Error).message));

if (out) { writeFileSync(resolve(vdir, out), `${answer.trim()}\n`); console.error(`wrote ${ch.paths.videos}/${slug}/${out}`); }
console.log(answer.trim());
