/**
 * Fact tooling: every number in a video needs a sourced claim, verified by a person.
 *   vp check <video> [--stage draft|voice|upload] [--target 5-8] [--voice auto|none] [--claims f] [--json]
 *   vp check <video> --script        Write stage: claims sheet + numbers in script.md (no storyboard needed);
 *                                    writes <out>/<video>/facts-script.json for the studio
 *   vp facts init <video>            add a [VERIFY] stub claim for every unsourced number
 *   vp facts sources <video> [--write]  Sources end-card scene from the claims sheet (needs a Sources component)
 *   vp facts description <video>     sources block for the YouTube description
 *   vp facts script <video> [--lang en]  read-aloud script with timings
 *   vp facts schema                  claims sheet JSON Schema
 * Claims sheet: videos/<slug>/claims.json. Exit 1 when check finds an error (draft: unverified = warning; voice/upload: error).
 */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {basename, dirname, join, resolve} from 'node:path';
import {Storyboard} from '../src/schema/storyboard';
import {ClaimsSheet, claimsJsonSchema, STAGE_NAMES, type Stage} from '../src/factcheck/claims';
import * as C from '../src/factcheck/check';
import * as X from '../src/factcheck/extract';
import {loadChannel, loadRegistry, OUT, PUBLIC, storyboardPath} from './channel';
import {mkdirSync} from 'node:fs';

const argv = process.argv.slice(2);
const cmd = argv[0];
const flag = (k: string) => argv.includes(`--${k}`);
const arg = (k: string, d?: string) => { const i = argv.indexOf(`--${k}`); return i > 0 ? argv[i + 1] : d; };
const target = argv.slice(1).find((a, i, all) => !a.startsWith('--') && !(all[i - 1] ?? '').startsWith('--'));
const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const today = new Date().toISOString().slice(0, 10);
const fail = (msg: string): never => { console.error(msg); process.exit(1); };
const zodErrors = (label: string, issues: {path: PropertyKey[]; message: string}[]) => issues.map((i) => `  ${label} ${i.path.join('.') || '(root)'}: ${i.message}`).join('\n');

if (cmd === 'schema') { console.log(JSON.stringify(claimsJsonSchema(), null, 1)); process.exit(0); }
if (!target) fail(`usage: vp ${cmd === 'check' ? 'check' : 'facts <init|sources|description|script|schema>'} <video> (see cli/facts.ts)`);

const ch = loadChannel();
const sbPath = resolve(storyboardPath(target!));
const claimsPath = () => resolve(arg('claims') ?? (basename(sbPath) === 'storyboard.json' ? join(dirname(sbPath), 'claims.json') : sbPath.replace(/\.json$/, '.claims.json')));
function loadStory() {
  const r = Storyboard.safeParse(readJson(sbPath));
  if (!r.success) return fail(`storyboard ${sbPath} is not schema-valid (run vp validate):\n${zodErrors('storyboard', r.error.issues)}`);
  return r.data;
}
function loadSheet() {
  const p = claimsPath(); if (!existsSync(p)) return null;
  const r = ClaimsSheet.safeParse(readJson(p));
  if (!r.success) return fail(`claims sheet ${p} is not schema-valid:\n${zodErrors('claims', r.error.issues)}`);
  return r.data;
}
const hooks = async () => Object.fromEntries(Object.entries(await loadRegistry()).filter(([, e]) => e.facts).map(([k, e]) => [k, e.facts!]));

if (cmd === 'check' && flag('script')) {
  const dir = dirname(sbPath);
  const slug = basename(dir);
  const read = (f: string) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : '');
  if (!read('script.md')) fail(`no script at ${join(dir, 'script.md')}: run the Script step first`);
  const issues = C.checkScript(read('script.md'), read('beats.md'), loadSheet(), {slug, rules: ch.factcheck});
  const errors = issues.filter((i) => i.level === 'error');
  const line = (i: C.Issue) => `${i.claim ? `${i.claim}: ` : ''}${i.message}`;
  const research = errors.some((i) => C.RESEARCH_CODES.has(i.code));
  const fix = errors.length ? {step: research ? 'research' : 'script', instruction: `The fact check of the script failed. Fix every item, then finish the step:\n${errors.map((i) => `- ${i.code}: ${line(i)}`).join('\n')}`} : null;
  const report = join(resolve(OUT()), slug, 'facts-script.json');
  mkdirSync(dirname(report), {recursive: true});
  writeFileSync(report, JSON.stringify({ok: !errors.length, fails: errors.map(line), warnings: issues.filter((i) => i.level === 'warn').map(line), fix, at: new Date().toISOString()}, null, 1) + '\n');
  if (flag('json')) console.log(JSON.stringify({video: slug, mode: 'script', errors: errors.length, issues}, null, 1));
  else { for (const i of issues) console.log(`${i.level.padEnd(6)}${i.code.padEnd(24)}${line(i)}`); console.log(`\n${slug} · script fact check → ${errors.length} errors, ${issues.length - errors.length} warnings (${report})`); }
  // --report: the studio reads the file as a gate (failures send the step back), so the run itself succeeds.
  process.exit(errors.length && !flag('report') ? 1 : 0);
}
if (cmd === 'check') {
  const sb = loadStory(); const sheet = loadSheet();
  const stage = arg('stage', 'draft') as Stage; if (!STAGE_NAMES.includes(stage)) fail(`--stage must be one of ${STAGE_NAMES.join(', ')}`);
  const t = arg('target'); const targetMinutes = (t ? t.split('-').map(Number) : ch.factcheck.targetMinutes) as [number, number] | undefined;
  const voice: Record<string, any> = {};
  if (arg('voice', 'auto') === 'auto') for (const l of ch.languages) { const f = join(PUBLIC(), 'voice', sb.meta.slug, l, 'manifest.json'); if (existsSync(f)) voice[l] = readJson(f); }
  const {targetMinutes: _, ...rules} = ch.factcheck;
  const issues = C.check(sb, sheet, {stage, targetMinutes: t ? targetMinutes : undefined, voice, langs: sb.meta.langs, rules, facts: await hooks()});
  const n = (l: string) => issues.filter((i) => i.level === l).length;
  if (flag('json')) console.log(JSON.stringify({video: sb.meta.slug, stage, errors: n('error'), warnings: n('warn'), issues}, null, 1));
  else {
    const pad = (s: unknown, w: number) => String(s ?? '').padEnd(w);
    const idW = Math.max(8, ...issues.map((i) => (i.scene ?? i.claim ?? '').length)) + 2;
    const rank = (l: string) => ['error', 'warn', 'info'].indexOf(l);
    for (const i of issues.sort((a, b) => rank(a.level) - rank(b.level)))
      console.log(`${pad(i.level, 6)}${pad(i.code, 24)}${pad(i.scene ?? i.claim ?? '', idW)}${i.lang ? `[${i.lang}] ` : ''}${i.message}${i.where ? `  (${i.where})` : ''}`);
    console.log(`\n${sb.meta.slug} · stage ${stage} · ${sheet ? `${sheet.claims.length} claims` : 'no claims sheet'} · voice ${Object.keys(voice).join(',') || 'estimated'} → ${n('error')} errors, ${n('warn')} warnings`);
  }
  process.exit(n('error') ? 1 : 0);
} else if (cmd === 'init') {
  const sb = loadStory(); const p = claimsPath(); const facts = await hooks();
  const sheet = loadSheet() ?? {story: sb.meta.slug, claims: [] as any[], names: [] as string[], exempt: [], signoff: {}};
  const covered = (scene: string, v: number) => sheet.claims.some((c) => c.scenes.includes(scene) && (c.values ?? []).some((x: number) => X.sameValue(v, x)));
  let added = 0;
  for (const sc of sb.scenes) {
    const vals = new Map<number, string>();
    const base = sb.meta.base ?? 'en';
    for (const sp of X.spots(sc, base, base)) for (const tok of X.numbers(sp.text, base, sheet.names ?? [])) if (tok.kind !== 'magnitude') vals.set(tok.value, tok.raw);
    for (const d of X.dataNumbers(sc, facts[sc.component])) if (![...vals.keys()].some((v) => X.sameValue(v, d.value))) vals.set(d.value, String(d.value));
    for (const [v, raw] of vals) if (!covered(sc.id, v)) {
      sheet.claims.push({id: `${sc.id}-${raw.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`.replace(/-+$/, ''), text: `[VERIFY] ${raw} (scene ${sc.id}): write the claim as one sentence`, kind: 'number', values: [v], scenes: [sc.id], sources: [], checked: today, confidence: 'low', verified: false});
      added++;
    }
  }
  writeFileSync(p, JSON.stringify(sheet, null, 1) + '\n');
  console.log(`${added} stub claim(s) added -> ${p}\nFill text + sources, then a PERSON sets verified/verifiedBy. Words like "billions" need a claim with values or phrases too (vp check lists them).`);
} else if (cmd === 'sources' || cmd === 'description') {
  const sb = loadStory(); const sheet = loadSheet() ?? fail(`no claims sheet at ${claimsPath()}`);
  if (cmd === 'description') { console.log(C.descriptionText(sb, sheet)); process.exit(0); }
  const scene = {
    id: 'sources', section: 'sources', component: 'Sources',
    narration: {en: 'Every number in this video has a source. The links are in the description.'},
    text: {title: {en: 'Sources'}, note: {en: 'Links in the description'}},
    props: {title: '$text.title', note: '$text.note', items: C.sourceList(sb, sheet).map(({claims: _, ...s}) => s)},
    motion: {enter: 'fade'},
  };
  if (!flag('write')) { console.log(JSON.stringify(scene, null, 1)); process.exit(0); }
  const raw = readJson(sbPath); const i = raw.scenes.findIndex((s: any) => s.component === 'Sources');
  if (i >= 0) raw.scenes[i] = {...scene, id: raw.scenes[i].id, narration: {...scene.narration, ...raw.scenes[i].narration}, text: {...scene.text, ...raw.scenes[i].text}}; else raw.scenes.push(scene);
  writeFileSync(sbPath, JSON.stringify(raw, null, 1) + '\n');
  console.log(`${i >= 0 ? 'replaced' : 'added'} Sources scene (${scene.props.items.length} sources) in ${sbPath}. Translate its narration/text for other languages.`);
} else if (cmd === 'script') console.log(C.readAloud(loadStory(), arg('lang', 'en')));
else fail('usage: vp facts <init|sources|description|script|schema> <video>');
