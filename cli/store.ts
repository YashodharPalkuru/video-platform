/**
 * The local store (src/store, docs/store.md).
 *   vp pull <ch> [video] [--steal] [--yes] [--force] [--no-runtime]      current versions -> ~/StudioCache/<ch>/ (VP_CACHE_DIR); takes the video's lease
 *   vp push <ch> [video] [--by owner|claude|tool] [--keep] [--dry-run]   changed files -> new versions; gives the lease back
 *   vp import <repo> --id <channel-id> [--store <dir>] [--dry-run] [--force] [--json]   a channel repo -> the store (the repo is only read)
 *   vp store init | status [ch] | verify | plan <channel-dir> [--json] | runtime <channel-folder> | lease <ch> <video> --renew|--release
 * Store root: VP_STORE_DIR (default ~/StudioData). Holder: VP_HOLDER (default user@host). created_by: --by or VP_CREATED_BY.
 */
import {createInterface} from 'node:readline/promises';
import {initStore, planImport, storeStatus, verifyStore} from '../src/store/admin';
import {openLocalStore} from '../src/store/local';
import {acquireLease, cacheRoot, holderId, leaseState, pull, push, releaseLease, renewLease, syncStatus} from '../src/store/sync';
import {keys} from '../src/store/model';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {ensureRuntime} from '../src/store/runtime';
import {importChannel} from '../src/store/import';

const args = process.argv.slice(2);
const flag = (k: string) => args.includes(`--${k}`);
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && ['--by', '--id', '--store'].includes(args[i - 1])));
const [sub, ...rest] = pos;
const usage = (msg: string) => { console.error(msg); process.exit(2); };
const mb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${(b / 1e6).toFixed(1)} MB`);
const s = openLocalStore(opt('store') ?? undefined);
const holder = holderId();

const confirm = async (q: string) => {
  if (flag('yes')) return true;
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({input: process.stdin, output: process.stdout});
  try { return /^y(es)?$/i.test((await rl.question(`${q} [y/N] `)).trim()); } finally { rl.close(); }
};

const createdBy = () => {
  const by = opt('by') ?? process.env.VP_CREATED_BY ?? 'owner';
  if (!['owner', 'claude', 'tool'].includes(by)) usage(`--by must be owner, claude or tool (got "${by}")`);
  return by as 'owner' | 'claude' | 'tool';
};

switch (sub) {
  case 'pull': {
    const [ch, video] = rest;
    if (!ch) usage('usage: vp pull <channel> [video] [--steal] [--yes] [--force]');
    let steal: 'expired' | 'force' | undefined;
    if (video && flag('steal')) {
      const v = await s.docs.get(keys.video(ch, video).pk, keys.video(ch, video).sk);
      const st = leaseState(v, holder);
      if (st === 'held') {
        if (!(await confirm(`${v!.lease_holder} is editing ${ch}/${video} until ${v!.lease_until}; their unpushed edits will conflict. Take the lease?`))) usage('not taken (pass --yes to take it without asking)');
        steal = 'force';
      } else steal = 'expired';
    }
    const r = await pull(s, {ch, video, holder, steal, force: flag('force')});
    console.log(`pulled ${ch}${video ? `/${video}` : ''} -> ${r.dir}: ${r.written.length} written, ${r.same} unchanged, ${r.removed.length} removed${r.lease ? `; lease until ${r.lease}` : ''}`);
    if (!flag('no-runtime') && existsSync(join(r.dir, 'channel.yaml'))) {
      const rt = ensureRuntime(r.dir);
      if (rt.mode === 'platform') console.log(`runtime: platform packages and Remotion entry (${rt.wrote.join(', ')})`);
    }
    break;
  }
  case 'push': {
    const [ch, video] = rest;
    if (!ch) usage('usage: vp push <channel> [video] [--by owner|claude|tool] [--keep] [--dry-run]');
    if (flag('dry-run')) {
      const st = syncStatus({ch, video, holder});
      for (const c of st.changes) console.log(`${c.kind.padEnd(6)} ${c.rel}`);
      for (const u of st.unmapped) console.log(`skip   ${u} (no rule in FILE_MAP)`);
      console.log(`${st.changes.length} to push, ${st.unchanged} unchanged, ${st.notSynced} local-only`);
      break;
    }
    const r = await push(s, {ch, video, holder, createdBy: createdBy(), jobId: process.env.VP_QUEUE_JOB, keepLease: flag('keep')});
    for (const u of r.unmapped) console.log(`skip   ${u} (no rule in FILE_MAP)`);
    console.log(`pushed ${ch}${video ? `/${video}` : ''}: ${r.versions} new version${r.versions === 1 ? '' : 's'}, ${r.changes.filter((c) => c.kind === 'delete').length} deleted, ${r.unchanged} unchanged${r.released.length ? `; lease given back (${r.released.join(', ')})` : ''}`);
    break;
  }
  case 'import': {
    const [repo] = rest;
    const ch = opt('id');
    if (!repo || !ch) usage('usage: vp import <channel-repo> --id <channel-id> [--store <dir>] [--dry-run] [--force] [--json]');
    const r = await importChannel({repo, ch: ch!, stores: s, dryRun: flag('dry-run'), force: flag('force')});
    if (flag('json')) { console.log(JSON.stringify(r, null, 2)); break; }
    const p = r.provenance;
    console.log(`${r.dryRun ? 'would import' : 'imported'} ${p.repo} -> ${ch} in ${s.root} (${(r.ms / 1000).toFixed(1)} s)`);
    console.log(`  source: ${p.commit ?? 'not a git repo'}${p.branch ? ` on ${p.branch}` : ''}${p.dirty ? `, ${p.dirty} uncommitted files (imported as they are on disk)` : ''}`);
    console.log(`  files: ${r.files.stored} stored (${mb(r.files.bytes)})${r.dryRun ? '' : `: ${r.files.versions} new versions, ${r.files.unchanged} unchanged`}`);
    console.log(`  items: ${Object.entries(r.items).map(([k, n]) => `${n} ${k}`).join(', ') || 'none'}`);
    for (const u of r.files.unmapped) console.log(`  no rule, kept by the catch-all: ${u}`);
    for (const k of r.skipped) console.log(`  skipped: ${k}`);
    break;
  }
  case 'init': {
    const r = initStore(s);
    console.log(`${r.created ? 'made' : 'already there'}: ${r.root} (cache: ${cacheRoot()})`);
    break;
  }
  case 'status': {
    const [ch] = rest;
    const st = await storeStatus(s);
    console.log(`store ${st.root}: ${Object.entries(st.items).map(([k, n]) => `${n} ${k}`).join(', ') || 'empty'}; ${st.blobs} blobs (${mb(st.blobBytes)})`);
    console.log(`channels: ${st.channels.join(', ') || '-'}`);
    for (const l of st.leases) console.log(`lease ${l.video}: ${l.holder} until ${l.until}${l.expired ? ' (ran out)' : ''}`);
    if (ch) {
      const c = syncStatus({ch, holder});
      console.log(`cache ${c.dir}: ${c.changes.length} to push, ${c.unchanged} unchanged, ${c.notSynced} local-only`);
      for (const x of c.changes) console.log(`  ${x.kind.padEnd(6)} ${x.rel}`);
      for (const u of c.unmapped) console.log(`  skip   ${u}`);
    }
    break;
  }
  case 'verify': {
    const r = await verifyStore(s);
    for (const p of r.problems) console.log(`problem: ${p}`);
    console.log(`${r.items} items, ${r.blobs} blobs checked: ${r.problems.length ? `${r.problems.length} problem${r.problems.length > 1 ? 's' : ''}` : 'ok'}`);
    if (r.problems.length) process.exit(1);
    break;
  }
  case 'plan': {
    const [dir] = rest;
    if (!dir) usage('usage: vp store plan <channel-dir> [--json]');
    const p = planImport(dir);
    if (flag('json')) { console.log(JSON.stringify(p, null, 2)); break; }
    for (const r of p.classes) console.log(`${r.class.padEnd(34)} ${String(r.files).padStart(6)} files  ${mb(r.bytes).padStart(10)}`);
    for (const u of p.unmapped) console.log(`unmapped: ${u.path}`);
    break;
  }
  case 'runtime': {
    const [dir] = rest;
    if (!dir) usage('usage: vp store runtime <channel-folder>');
    const rt = ensureRuntime(dir);
    console.log(rt.mode === 'repo' ? `${dir} has its own node_modules: left as it is` : `runtime ready in ${dir}: ${rt.wrote.join(', ')}`);
    break;
  }
  case 'lease': {
    const [ch, video] = rest;
    if (!ch || !video || (!flag('renew') && !flag('release') && !flag('take'))) usage('usage: vp store lease <channel> <video> --take|--renew|--release');
    if (flag('release')) { console.log((await releaseLease(s, ch, video, holder)) ? 'lease given back' : 'you did not hold the lease'); break; }
    const v = flag('renew') ? await renewLease(s, ch, video, {holder}) : await acquireLease(s, ch, video, {holder});
    console.log(`lease on ${ch}/${video}: ${holder} until ${v.lease_until}`);
    break;
  }
  default:
    usage('usage: vp store init | status [ch] | verify | plan <channel-dir> [--json] | runtime <channel-folder> | lease <ch> <video> --take|--renew|--release');
}
