// Skills stay channel-agnostic: frontmatter present, no channel names or project paths.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../skills/', import.meta.url));
const skills = readdirSync(root, {withFileTypes: true}).filter((d) => d.isDirectory()).map((d) => d.name);
const BRANDED = /bit explorer|bit-explorer|monodot|kind of burgundy|think school|palki|\byash\b|\/mnt\/project-files/i;

test('13 skills, each with name + description frontmatter matching its folder', () => {
  assert.equal(skills.length, 13);
  for (const s of skills) {
    const md = readFileSync(`${root}${s}/SKILL.md`, 'utf8');
    const fm = /^---\nname: (.+)\ndescription: (.+)\n---/.exec(md);
    assert.ok(fm, `${s}: frontmatter`);
    assert.equal(fm![1].trim(), s);
    assert.ok(md.includes('## Channel context'), `${s}: channel context step`);
  }
});

test('no channel-specific names in skill files', () => {
  for (const s of skills) for (const f of readdirSync(`${root}${s}`, {withFileTypes: true}).filter((e) => e.isFile()).map((e) => e.name)) {
    const txt = readFileSync(`${root}${s}/${f}`, 'utf8');
    assert.ok(!BRANDED.test(txt), `${s}/${f}: ${txt.match(BRANDED)?.[0]}`);
  }
});

test('no channel-specific names in the engine, CLI or docs either', () => {
  const walk = (d: string): string[] => readdirSync(d, {withFileTypes: true}).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  const repo = fileURLToPath(new URL('../', import.meta.url));
  const files = ['src', 'cli', 'docs', 'studio-ui/src'].flatMap((d) => walk(`${repo}${d}`)).filter((f) => /\.(ts|tsx|mjs|js|py|html|md|json)$/.test(f));
  // Fixtures may name real places and sources; channel brands may not appear anywhere.
  const CHANNEL = /bit explorer|bit-explorer|bitexplorer|kind of burgundy|think school|palki/i;
  const hits = files.filter((f) => CHANNEL.test(readFileSync(f, 'utf8'))).map((f) => f.slice(repo.length));
  assert.deepEqual(hits, []);
});

test('no first-channel topic content (GPS video) or owner name in skills, engine, CLI, tests or docs', () => {
  const walk = (d: string): string[] => readdirSync(d, {withFileTypes: true}).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  const repo = fileURLToPath(new URL('../', import.meta.url));
  const files = ['src', 'cli', 'docs', 'skills', 'test', 'voices', 'studio-ui/src'].flatMap((d) => walk(`${repo}${d}`)).filter((f) => /\.(ts|tsx|mjs|js|py|html|md|json)$/.test(f) && !f.endsWith('test/skills.test.ts'));
  const TOPIC = /\bgps\b|satellite|constellation|trilateration|\byash\b|\bour final narrators\b/i;
  const hits = files.filter((f) => TOPIC.test(readFileSync(f, 'utf8'))).map((f) => `${f.slice(repo.length)}: ${readFileSync(f, 'utf8').match(TOPIC)?.[0]}`);
  assert.deepEqual(hits, []);
});

// The studio runs one Claude per video on skills/video-explainer: every tool the pipeline offers must be named there,
// or that Claude never uses it. Add a line here with each new command or kit piece.
test('the explainer skill names every tool the video pipeline offers', () => {
  const skill = readFileSync(root + 'video-explainer/SKILL.md', 'utf8');
  const tools: [string, RegExp][] = [
    ['style pick', /vp explainer style <slug> --use/], ['style suggester', /--suggest/], ['guest styles', /guest/i],
    ['shot intents', /`intent`/], ['shot cards', /vp shots list/], ['library scenes', /"library": \{"scene"/], ['scene menu', /vp scenes list/],
    ['hero picture', /`hero`/], ['kit setup', /vp scenes setup --kit/], ['beat grid', /beat grid/],
    ['video-math', /WarpGrid/], ['video-geo 3D', /Surface3D/], ['physics', /PhysicsScene/], ['finish', /finish/], ['shot joins', /"join"/],
  ];
  const missing = tools.filter(([, re]) => !re.test(skill)).map(([name]) => name);
  assert.deepEqual(missing, []);
});

// docs/capabilities.md maps every tool to the skill step that uses it (scripts/check-awareness.ts prints the matrix,
// with each channel's playbook). A new `vp` command must land in a skill step or in the map's Internal list.
test('every capability row names real skills, and each names the row\'s command or file', async () => {
  const {readCapabilities, platformGaps} = await import('../scripts/check-awareness');
  assert.ok(readCapabilities().length >= 30, 'docs/capabilities.md table');
  assert.deepEqual(platformGaps([]), [], 'fix the skill step or the row in docs/capabilities.md');
});

test('every registered vp command is named in a skill or in docs/capabilities.md "## Internal"', async () => {
  const {MODULES} = await import('../src/modules.gen');
  const {platformGaps} = await import('../scripts/check-awareness');
  const commands = MODULES.flatMap((m) => (m.commands ?? []).map((c) => c.name));
  assert.ok(commands.length > 40);
  assert.deepEqual(platformGaps(commands).filter((g) => g.startsWith('vp ')), [], 'name the command in the skill step that uses it, or list it as internal');
});
