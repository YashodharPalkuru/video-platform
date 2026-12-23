/**
 * vp ideas scout [--if-due]                      one scout for this channel: ideas/ideas.json (src/ideas)
 * vp ideas scout --all --workspace <dir> [--if-due]   every channel of a workspace (the studio's timers use this)
 * vp ideas list                                  the ideas waiting, saved, started and dropped
 * Claude runs read-only with web search on your Claude login (no API key). --if-due runs only when a run time
 * (channel.yaml ideas.times, default 08:00 once a day on this computer's clock) has passed since the last run.
 */
import {resolve} from 'node:path';
import {loadChannelAt} from '../src/studio/channels';
import {abs, isChannel, loadWorkspace} from '../src/studio/workspace';
import {claudeStatus} from '../src/studio/setup';
import {ranked, ideasConfig, nextSlot} from '../src/ideas/ideas';
import {readIdeas} from '../src/ideas/store';
import {scout} from '../src/ideas/scout';

const argv = process.argv.slice(2);
const arg = (k: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
const has = (k: string) => argv.includes(`--${k}`);
const [sub] = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && ['--workspace'].includes(argv[i - 1])));

if (sub === 'list' || !sub) {
  const f = readIdeas('.');
  if (!f.ideas.length) console.log('no ideas yet: vp ideas scout');
  for (const i of ranked(f.ideas)) console.log(`${i.status.padEnd(8)} ${i.kind.padEnd(9)} ${i.effort} ${String(i.score).padStart(2)}  ${i.title}${i.series ? `  [${i.series.id}${i.series.episode ? ` ep ${i.series.episode}` : ''}]` : ''}${i.dropped?.reason ? `  (${i.dropped.reason})` : ''}`);
  const last = f.runs.at(-1);
  if (last) console.log(`last scout ${last.at}${last.ok ? `: ${last.kept ?? 0} kept` : `: failed (${last.error})`}`);
} else if (sub === 'scout') {
  const ws = arg('workspace') ? resolve(arg('workspace')!) : undefined;
  const roots = has('all')
    ? (() => { const w = ws && loadWorkspace(ws); if (!w) throw new Error('--all needs --workspace <dir> with a workspace.yaml'); return w.channels.map((c) => abs(ws!, c)).filter(isChannel); })()
    : [process.cwd()];
  const st = claudeStatus(ws ?? resolve('..'));
  if (!st.available || !st.signedIn) { console.error(`vp ideas: Claude is ${st.available ? 'not signed in' : 'not installed'}; open the studio's Settings`); process.exit(1); }
  let failed = false;
  for (const root of roots) {
    let ch;
    try { ch = loadChannelAt(root); } catch (e) { console.error(`${root}: ${(e as Error).message}`); failed = true; continue; }
    const r = await scout(root, ch, {bin: st.bin, promptsFlag: st.promptsFlag}, {ifDue: has('if-due'), by: has('if-due') ? 'schedule' : 'owner'});
    const next = nextSlot(new Date(), ideasConfig(ch.ideas).times).toLocaleString();
    if (!r.ran) console.log(`${ch.name}: skipped (${r.skipped}); next run ${next}`);
    else if (r.error) { failed = true; console.error(`${ch.name}: the scout failed: ${r.error}`); }
    else console.log(`${ch.name}: ${r.kept} ideas${r.repeats?.length ? `; left out as repeats: ${r.repeats.join('; ')}` : ''}; next run ${next}`);
  }
  if (failed) process.exit(1);
} else {
  console.error('usage: vp ideas scout [--if-due] [--all --workspace <dir>] | vp ideas list');
  process.exit(2);
}
