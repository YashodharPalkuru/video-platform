/**
 * One command, with the human gates built in.
 *   vp make <video>            validate -> voice -> stills + contact sheet, then STOP for review
 *   vp make <video> --approve  same, then final render + SRT per language
 * Voice is the FREE draft unless --final (paid, gated: see src/engine/gates.ts; needs --confirm to spend).
 */
import {readFileSync} from 'node:fs';
import {validateStoryboard} from '../src/engine/validate';
import {Lang} from '../src/schema/storyboard';
import {runVoice} from './voice';
import {runStills} from './stills';
import {runRender} from './render';
import {arg, fileArg} from './remotion';
import {PUBLIC, loadChannel, loadRegistry} from './channel';

const file = fileArg();
if (!file) { console.error('usage: vp make <video> [--lang en,te] [--approve]'); process.exit(2); }
const {ok, issues, storyboard} = validateStoryboard(JSON.parse(readFileSync(file, 'utf8')), await loadRegistry(), loadChannel().languages, undefined, loadChannel().baseLanguage);
for (const i of issues) console.log(`${i.level}  ${i.where}: ${i.msg}`);
if (!ok || !storyboard) process.exit(1);
const langs = (arg('lang')?.split(',') ?? storyboard.meta.langs) as Lang[];
console.log('1/3 voice');
const v = await runVoice(storyboard, langs, {provider: arg('provider'), final: process.argv.includes('--final'), confirm: process.argv.includes('--confirm'), file});
if (v.dryRun) process.exit(0);
console.log('2/3 stills'); const sheets = await runStills(file, langs);
if (!process.argv.includes('--approve')) {
  console.log(`\nGATE: listen to ${PUBLIC()}/voice/${storyboard.meta.slug}/*/ and check:\n  ${sheets.join('\n  ')}\nThen re-run with --approve to render.`);
  process.exit(0);
}
console.log('3/3 render'); await runRender(file, langs, process.argv.includes('--draft') ? 'draft' : 'final', process.argv.includes('--allow-below-standard')); // --draft: 720p review render
