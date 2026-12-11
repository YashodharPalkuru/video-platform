// Fact tooling: extractor, claims sheet, checker, sources, CLI.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, cpSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Storyboard, type Storyboard as SB} from '../src/schema/storyboard';
import {ClaimsSheet, stageGates, type ClaimsSheetT} from '../src/factcheck/claims';
import {numbers, defaultFacts, speakable} from '../src/factcheck/extract';
import {check, descriptionText, readAloud, sourceList, type Issue} from '../src/factcheck/check';

const dir = fileURLToPath(new URL('./fixtures/facts/', import.meta.url));
const raw = JSON.parse(readFileSync(join(dir, 'storyboard.json'), 'utf8'));
const sheetRaw = JSON.parse(readFileSync(join(dir, 'claims.json'), 'utf8'));
const sb = () => Storyboard.parse(structuredClone(raw));
const sheet = () => ClaimsSheet.parse(structuredClone(sheetRaw));
const TODAY = '2026-12-11';
const run = (s: SB, c: ClaimsSheetT | null, o = {}) => check(s, c, {today: TODAY, ...o});
const codes = (is: Issue[], level?: Issue['level']) => is.filter((i) => !level || i.level === level).map((i) => i.code);
const vals = (s: string, l = 'en', names: string[] = []) => numbers(s, l, names).map((t) => t.value);

test('extract: markers and quantity tokens are not numbers; digits, magnitudes, Indian words', () => {
  assert.deepEqual(vals('In {#a}1947 and 2,300 and 1,00,000'), [1947, 2300, 100000]);
  assert.deepEqual(vals('It flies {q:sat_alt} up, 1.5 million times'), [1.5e6]);
  assert.deepEqual(vals('billions of switches'), [1e9]);
  assert.deepEqual(vals('12 लाख, 4.2 करोड़', 'hi'), [1.2e6, 4.2e7]);
  assert.deepEqual(vals('dos mil, 2.300', 'es'), [2.3]); // spelled numbers are English-only
  assert.deepEqual(defaultFacts({bars: [{label: 'a', value: 5, at: 2}], values: {tx: 3}, x: 9}).map((d) => d.value), [5, 3]);
});

test('fixture passes at draft stage with no errors', () => {
  const is = run(sb(), sheet());
  assert.deepEqual(codes(is, 'error'), []);
  assert.ok(codes(is, 'warn').includes('CLAIM_UNVERIFIED'));
});

test('voice stage: unverified claims and per-language translation sign-offs are errors', () => {
  const is = run(sb(), sheet(), {stage: 'voice', langs: ['en', 'hi', 'es']});
  assert.ok(codes(is, 'error').includes('CLAIM_UNVERIFIED'));
  const gates = is.filter((i) => i.code === 'SIGNOFF_MISSING').map((i) => i.message);
  assert.ok(gates.some((m) => m.includes('translation-es')) && gates.some((m) => m.includes('translation-hi')));
  assert.deepEqual(stageGates('upload', ['en', 'ta']).filter((g) => g.startsWith('translation')), ['translation-ta']);
});

test('unsourced spoken, chart and quantity numbers are flagged', () => {
  const s = sheet(); s.claims = s.claims.filter((c) => c.id !== 'intel-4004');
  const is = run(sb(), s).filter((i) => i.level === 'error');
  assert.ok(is.some((i) => i.code === 'NUMBER_UNSOURCED' && i.scene === 'count' && i.where === 'narration'));
  assert.ok(is.some((i) => i.code === 'DATA_UNSOURCED' && i.where === 'props.bars[0].value'));
  const st = sb(); delete (st.quantities.wafer as any).source;
  assert.ok(codes(run(st, sheet())).includes('QUANTITY_UNSOURCED'));
  // a registry facts hook replaces the default
  const hooked = run(sb(), sheet(), {facts: {BarChart: () => [{where: 'props.extra', value: 42}]}});
  assert.ok(hooked.some((i) => i.code === 'DATA_UNSOURCED' && i.where === 'props.extra'));
});

test('translations: untranslated, wrong script (hi), Spanish has no script check, numbers differ', () => {
  const st = sb();
  st.scenes[0].narration!.hi = st.scenes[0].narration!.en;
  st.scenes[1].narration!.es = 'En {#y}1971 un chip tenía 2,400.';
  const is = run(st, sheet());
  assert.ok(is.some((i) => i.code === 'UNTRANSLATED' && i.lang === 'hi' && i.scene === 'intro'));
  assert.ok(is.some((i) => i.code === 'NUMBERS_DIFFER' && i.lang === 'es' && i.scene === 'count'));
  const st2 = sb(); st2.scenes[0].narration!.hi = 'latin only text here';
  assert.ok(run(st2, sheet()).some((i) => i.code === 'WRONG_SCRIPT' && i.lang === 'hi'));
  assert.ok(!run(sb(), sheet()).some((i) => i.code === 'WRONG_SCRIPT' && i.lang === 'es'));
});

test('channel rules: banned words, sections, scene length', () => {
  const st = sb(); st.scenes[0].narration!.en = 'This is wild. ' + 'Then the count kept doubling, about every two years. '.repeat(6);
  const is = codes(run(st, sheet(), {rules: {banned: ['wild']}, targetMinutes: [5, 8]}));
  for (const k of ['BANNED_WORD', 'SCENE_TOO_LONG', 'LENGTH_OFF_TARGET']) assert.ok(is.includes(k), k);
  assert.ok(codes(run(sb(), sheet(), {rules: {sections: ['close']}, targetMinutes: [5, 8]})).includes('SECTION_MISSING'));
});

test('sources list, description and read-aloud script', () => {
  assert.deepEqual(sourceList(sb(), sheet()).map((s) => s.publisher), ['Apple', 'Intel', 'SEMI']);
  assert.match(descriptionText(sb(), sheet()), /^Sources\n1\. Apple/);
  const script = readAloud(sb());
  assert.match(script, /## cold open/); assert.ok(!script.includes('{#y}'));
});

test('CLI: vp check exits 0 at draft and 1 at voice; facts init stubs unsourced numbers', () => {
  const ch = mkdtempSync(join(tmpdir(), 'vp-facts-'));
  writeFileSync(join(ch, 'channel.yaml'), `version: 1\nname: T\nhandle: "@t"\nlanguages: [en, hi, es]\nremotion: {registry: ${JSON.stringify(fileURLToPath(new URL('./fixtures/registry.ts', import.meta.url)))}}\n`);
  mkdirSync(join(ch, 'videos/chips'), {recursive: true});
  cpSync(join(dir, 'storyboard.json'), join(ch, 'videos/chips/storyboard.json'));
  cpSync(join(dir, 'claims.json'), join(ch, 'videos/chips/claims.json'));
  const vp = (...a: string[]) => spawnSync(process.execPath, [fileURLToPath(new URL('../cli/vp.mjs', import.meta.url)), ...a], {cwd: ch, encoding: 'utf8'});
  const ok = vp('check', 'chips', '--json');
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).errors, 0);
  assert.equal(vp('check', 'chips', '--stage', 'voice').status, 1);
  writeFileSync(join(ch, 'videos/chips/claims.json'), JSON.stringify({...sheetRaw, claims: []}));
  const init = vp('facts', 'init', 'chips');
  assert.equal(init.status, 0, init.stderr);
  const stub = JSON.parse(readFileSync(join(ch, 'videos/chips/claims.json'), 'utf8'));
  assert.ok(stub.claims.length >= 3 && stub.claims.every((c: any) => c.verified === false && c.text.startsWith('[VERIFY]')));
});

test('speakable blanks {q:key:1}/{q:key:2}/{q:key:n} without leaking the suffix digit', () => {
  for (const t of ['{q:sat_alt:1}', '{q:sat_alt:2}', '{q:sat_alt:n}', '{q:sat_alt}']) {
    assert.deepEqual(numbers(speakable(`Height ${t} up`), 'en'), [], t);
  }
});
