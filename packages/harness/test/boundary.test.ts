/** The harness and the platform meet only at a command line: neither imports the other's code. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const pkg = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, ''), root = resolve(pkg, '..', '..');
const code = (dir: string): string[] => readdirSync(dir, {withFileTypes: true}).flatMap((d) => d.name === 'node_modules' || d.name === 'dist' ? [] : d.isDirectory() ? code(join(dir, d.name)) : /\.(ts|tsx|mjs|js)$/.test(d.name) ? [join(dir, d.name)] : []);
const SPEC = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\(\s*)(['"])([^'"]+)\1/g;
const imports = (file: string) => [...readFileSync(file, 'utf8').matchAll(SPEC)].map((m) => m[2]);
const inside = (dir: string, p: string) => !relative(dir, p).startsWith('..');

test('the harness imports nothing from the platform', () => {
  const files = code(pkg), bad = files.flatMap((f) => imports(f).filter((s) => (s.startsWith('.') ? !inside(pkg, resolve(dirname(f), s)) : s.startsWith('@studio/video-platform'))).map((s) => `${relative(root, f)}: ${s}`));
  assert.ok(files.length > 20);
  assert.deepEqual(bad, []);
  assert.ok(!('@studio/video-platform' in JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8')).dependencies));
});

test('the platform imports nothing from the harness: it starts it as a command', () => {
  const files = ['src', 'cli', 'test', 'scripts', 'studio-ui/src'].flatMap((d) => code(join(root, d)));
  const bad = files.flatMap((f) => imports(f).filter((s) => (s.startsWith('.') ? inside(pkg, resolve(dirname(f), s)) : s.startsWith('@studio/harness'))).map((s) => `${relative(root, f)}: ${s}`));
  assert.ok(files.length > 200);
  assert.deepEqual(bad, []);
});
