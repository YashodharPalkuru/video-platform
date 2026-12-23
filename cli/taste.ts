/**
 * vp taste [show] [--step <step>] [--json]   what the owner picked and turned down, and how often the recommended option was taken
 * vp taste notes [--step <step>]             the picks that taught something, as the agents read them before each step
 * vp taste fill                              earlier picks, from the videos' chats, into videos/<slug>/choices.json
 * vp taste ignore <slug> "<why>"             these picks are not the owner's taste (a test video)
 */
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {loadChannel} from './channel';
import {backfill, channelChoices, ignoreChoices, tasteByStep, tasteNotes} from '../src/taste/choices';

const args = process.argv.slice(2), root = process.cwd(), ch = loadChannel();
const die = (m: string): never => { console.error(`vp taste: ${m}`); process.exit(1); };
const si = args.indexOf('--step'), step = si >= 0 ? args[si + 1] ?? die('--step <step>') : undefined;
const cmd = args[0]?.startsWith('--') || !args[0] ? 'show' : args[0];
if (cmd === 'fill') console.log(`${backfill(root, ch)} earlier answers added`);
else if (cmd === 'ignore') {
  const [, slug, ...why] = args;
  if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug) || !why.length) die('usage: vp taste ignore <slug> "<why>"');
  const vdir = join(root, ch.paths.videos, slug);
  if (!existsSync(vdir)) die(`no video ${slug}`);
  ignoreChoices(vdir, why.join(' '));
  console.log(`${slug}: its picks no longer count`);
} else if (cmd === 'notes') console.log(tasteNotes(channelChoices(root, ch).filter((c) => !step || c.step === step)));
else if (cmd === 'show') {
  const cs = channelChoices(root, ch).filter((c) => !step || c.step === step), by = tasteByStep(cs);
  if (args.includes('--json')) console.log(JSON.stringify({steps: by, choices: cs}, null, 2));
  else {
    if (!cs.length) console.log('no picks recorded yet (vp taste fill reads earlier ones from the chats)');
    for (const s of by) console.log(`${s.step.padEnd(10)} ${String(s.picks).padStart(3)} picks${s.recommended ? `  recommended taken ${s.taken} of ${s.recommended} (${Math.round(s.taken / s.recommended * 100)}%, luck ${Math.round(s.luck * 100)}%)` : ''}${s.typed ? `  answered in words ${s.typed}` : ''}`);
    if (step) for (const c of cs) console.log(`\n${c.slug} · ${c.at.slice(0, 10)}\n${c.options.map((o) => `  ${o.id === c.picked ? '●' : '○'} ${o.title}${o.recommended ? ' (recommended)' : ''}`).join('\n')}${c.said ? `\n  said: ${c.said}` : ''}`);
  }
} else die(`unknown command "${cmd}"`);
