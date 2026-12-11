/**
 * Human gate before any paid voice.
 *   vp approve <video> script   after reading the script (validate must pass, no [VERIFY])
 *   vp approve <video> draft    after listening to the free draft voice and checking stills/render
 *   vp approve <video> status
 * Each approval stores a fingerprint of the narration; any later narration edit voids it (src/engine/gates.ts).
 */
import {PUBLIC, loadChannel, loadRegistry, storyboardPath} from './channel';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {approve, narrationHash, paidGate} from '../src/engine/gates';
import {validateStoryboard} from '../src/engine/validate';
import {Lang} from '../src/schema/storyboard';

const [arg0, stage] = process.argv.slice(2);
const file = arg0 && storyboardPath(arg0);
if (!file || !['script', 'draft', 'status'].includes(stage)) { console.error('usage: vp approve <video> script|draft|status'); process.exit(2); }
const raw = JSON.parse(readFileSync(file, 'utf8'));
const {ok, issues, storyboard: sb} = validateStoryboard(raw, await loadRegistry(), loadChannel().languages, undefined, loadChannel().baseLanguage);
if (stage === 'status') {
  const why = sb ? paidGate(sb) : ['storyboard does not validate'];
  console.log(`narration ${sb ? narrationHash(sb) : '?'}\nscript: ${raw.approved?.script?.at ?? 'not approved'}\ndraft:  ${raw.approved?.draft?.at ?? 'not approved'}`);
  console.log(why.length ? `paid voice: BLOCKED\n  - ${why.join('\n  - ')}` : 'paid voice: allowed (still needs --confirm and the caps)');
  process.exit(0);
}
if (!ok || !sb) {
  for (const i of issues.filter((x) => x.level === 'error')) console.log(`ERROR  ${i.where}: ${i.msg}`);
  console.error('not approved: fix the errors first (vp validate)');
  process.exit(1);
}
if (stage === 'draft') {
  const langs = sb.meta.langs as Lang[];
  const missing = langs.filter((l) => {
    const mf = join(PUBLIC(), 'voice', sb.meta.slug, l, 'manifest.json');
    return !existsSync(mf) || JSON.parse(readFileSync(mf, 'utf8')).provider !== 'draft';
  });
  if (missing.length) { console.error(`not approved: no draft voice for ${missing.join(', ')}. Run: vp voice ${file}`); process.exit(1); }
}
const r = approve(sb, stage as 'script' | 'draft');
if ('error' in r) { console.error(`not approved: ${r.error}`); process.exit(1); }
raw.approved = r.approved;
writeFileSync(file, JSON.stringify(raw, null, 2) + '\n');
console.log(`approved ${stage} for ${file} (narration ${narrationHash(sb)})`);
