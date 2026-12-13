#!/usr/bin/env node
// Build: compile src/ and cli/ TypeScript to plain ES modules in dist/ (same tree), plus .d.ts for the library.
// Why: Node refuses to strip types from .ts files inside node_modules (ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING),
// so a published package must ship JS. One file in, one file out (no bundling): import.meta.url keeps pointing at
// the module's own file, which the CLI relies on (`import.meta.url === file://argv[1]`, sibling .py/.html assets).
import {spawnSync} from 'node:child_process';
import {cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist');
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const isSource = (f) => /\.tsx?$/.test(f) && !/\.d\.ts$|\.test\.tsx?$/.test(f);

rmSync(out, {recursive: true, force: true});
const sources = ['src', 'cli'].flatMap((d) => walk(join(root, d))).filter(isSource);

await build({
  entryPoints: sources,
  outdir: out,
  outbase: root,
  bundle: false,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  jsx: 'automatic',
  sourcemap: false,
  logLevel: 'warning',
});

// Runtime assets the CLI reads next to its own file.
for (const f of walk(join(root, 'cli')).filter((f) => /\.(html|py|txt|swift)$/.test(f) && !/\/test_[^/]*\.py$/.test(f))) cpSync(f, join(out, relative(root, f)));

// Types for the library entries (consumers typecheck against these).
const tsc = spawnSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', join(root, 'tsconfig.build.json')], {stdio: 'inherit'});
if (tsc.status !== 0) process.exit(tsc.status ?? 1);

// Node's ESM loader needs full specifiers: './x' -> './x.js', './voice' -> './voice/index.js'.
const SPEC = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]*)\2/g;
const fix = (file) => {
  const srcDir = join(root, relative(out, dirname(file)));
  const text = readFileSync(file, 'utf8').replace(SPEC, (m, pre, q, spec) => {
    if (/\.(m?js|json|css)$/.test(spec)) return m;
    const base = resolve(srcDir, spec.replace(/\.tsx?$/, ''));
    const to = ['.ts', '.tsx'].some((e) => existsSync(base + e)) ? `${spec.replace(/\.tsx?$/, '')}.js` : ['index.ts', 'index.tsx'].some((i) => existsSync(join(base, i))) ? `${spec.replace(/\/$/, '')}/index.js` : null;
    if (!to) throw new Error(`${relative(root, file)}: cannot resolve ${spec}`);
    return `${pre}${q}${to}${q}`;
  });
  writeFileSync(file, text);
};
const emitted = walk(out).filter((f) => /\.(js|d\.ts)$/.test(f));
emitted.forEach(fix);
console.error(`built ${sources.length} modules -> dist/ (${emitted.filter((f) => f.endsWith('.d.ts')).length} .d.ts)`);
