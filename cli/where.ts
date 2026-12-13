/** vp where: where each kind of work runs for this channel (channel.yaml `run:`), and the targets it names. */
import {runConfigAt} from './run-exec';
import {routeJob} from '../src/run/route';

const cfg = runConfigAt(process.cwd());
const rows: {work: string; where: string; note?: string}[] = [
  ...['voice', 'stills', 'render', 'qa', 'shorts', 'validate'].map((c) => ({work: `vp ${c}`, job: {kind: 'vp' as const, args: [c], step: c}})),
  ...['topic', 'research', 'script', 'visuals', 'thumbnail', 'localize', 'publish'].map((s) => ({work: `${s} (agent)`, job: {kind: 'claude' as const, args: ['-p'], step: s}})),
].map(({work, job}) => {
  try { const r = routeJob(job, cfg); return {work, where: r.name, ...('reason' in r && r.reason ? {note: r.reason} : {})}; }
  catch (e) { return {work, where: 'error', note: (e as Error).message}; }
});
if (process.argv.includes('--json')) console.log(JSON.stringify({run: cfg ?? null, rows}, null, 2));
else {
  if (!cfg) console.log('No run: section in channel.yaml: everything runs on this computer.\n');
  for (const r of rows) console.log(`${r.work.padEnd(22)} ${r.where}${r.note ? `   (${r.note})` : ''}`);
  for (const [name, t] of Object.entries(cfg?.targets ?? {})) console.log(`\ntarget ${name}: ${t.kind === 'cloudrun' ? `Cloud Run job ${t.job} in ${t.project}/${t.region}, files via ${t.bucket}` : t.command.join(' ')}`);
}
