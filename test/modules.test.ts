// Module registration: generated lists are current, command names are unique, every command file exists, config keys = module ids.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {MODULES} from '../src/modules.gen';
import {MODULE_CONFIG} from '../src/schema/config.gen';
import {configGen, configIds, moduleIds, modulesGen, readmeTable, withTable} from '../scripts/modules';
import {Channel} from '../src/schema/channel';

const repo = fileURLToPath(new URL('../', import.meta.url));

test('generated module lists and README table are current (run npm run modules)', () => {
  assert.equal(readFileSync(join(repo, 'src/modules.gen.ts'), 'utf8'), modulesGen(), 'src/modules.gen.ts');
  assert.equal(readFileSync(join(repo, 'src/schema/config.gen.ts'), 'utf8'), configGen(), 'src/schema/config.gen.ts');
  const readme = readFileSync(join(repo, 'README.md'), 'utf8');
  assert.equal(withTable(readme, readmeTable(MODULES)), readme, 'README modules table');
});

test('every module folder is registered; ids match folders; commands are unique and have a cli file', () => {
  assert.deepEqual(MODULES.map((m) => m.id).sort(), moduleIds());
  const names = MODULES.flatMap((m) => (m.commands ?? []).map((c) => c.name));
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [], 'duplicate vp command');
  for (const m of MODULES) for (const c of m.commands ?? []) {
    assert.ok(existsSync(join(repo, 'cli', `${c.file}.ts`)), `cli/${c.file}.ts for vp ${c.name}`);
    assert.ok(c.usage.length && c.usage.every((u) => u.startsWith(`vp ${c.name}`)), `usage of vp ${c.name} starts with "vp ${c.name}"`);
  }
  const panelIds = MODULES.flatMap((m) => (m.studio ? [m.studio.id] : []));
  assert.deepEqual(panelIds.filter((n, i) => panelIds.indexOf(n) !== i), [], 'duplicate studio extension id');
});

test('module config sections land in channel.yaml under the module id, with defaults', () => {
  assert.deepEqual(Object.keys(MODULE_CONFIG).sort(), configIds());
  const ch = Channel.parse({version: 1, name: 'x'});
  for (const k of configIds()) assert.ok((ch as Record<string, unknown>)[k] !== undefined, `channel.${k} has a default`);
});
