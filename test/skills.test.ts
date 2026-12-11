// Skills stay channel-agnostic: frontmatter present, no channel names or project paths.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../skills/', import.meta.url));
const skills = readdirSync(root, {withFileTypes: true}).filter((d) => d.isDirectory()).map((d) => d.name);
const BRANDED = /bit explorer|bit-explorer|monodot|kind of burgundy|think school|palki|\byash\b|\/mnt\/project-files/i;

test('8 skills, each with name + description frontmatter matching its folder', () => {
  assert.equal(skills.length, 8);
  for (const s of skills) {
    const md = readFileSync(`${root}${s}/SKILL.md`, 'utf8');
    const fm = /^---\nname: (.+)\ndescription: (.+)\n---/.exec(md);
    assert.ok(fm, `${s}: frontmatter`);
    assert.equal(fm![1].trim(), s);
    assert.ok(md.includes('## Channel context'), `${s}: channel context step`);
  }
});

test('no channel-specific names in skill files', () => {
  for (const s of skills) for (const f of readdirSync(`${root}${s}`)) {
    const txt = readFileSync(`${root}${s}/${f}`, 'utf8');
    assert.ok(!BRANDED.test(txt), `${s}/${f}: ${txt.match(BRANDED)?.[0]}`);
  }
});
