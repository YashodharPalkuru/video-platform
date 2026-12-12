#!/usr/bin/env node
// Pack check: packs the package the way `npm publish` would, installs the tarball into a throwaway
// node_modules, and proves a consumer needs no TypeScript loader:
//   1. no .ts/.tsx runtime files in the tarball (only .d.ts; templates/ holds channel source, copied not run), no tests or examples
//   2. every relative import in the shipped JS resolves to a shipped file
//   3. plain `node` (NODE_OPTIONS cleared, so no tsx) imports every export by package name, from inside node_modules,
//      where Node refuses to strip types (ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING)
//   4. the installed `vp` bin runs against examples/minimal
//   5. `vp create-channel` from the tarball makes a channel that `vp channel` and `vp validate hello` accept
// Usage: node scripts/check-pack.mjs [--keep]
import {execFileSync, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const tmp = mkdtempSync(join(tmpdir(), 'vp-pack-'));
const problems = [];
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));

try {
  const [{filename}] = JSON.parse(execFileSync('npm', ['pack', '--json', '--silent', '--pack-destination', tmp], {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']}));
  const nm = join(tmp, 'consumer', 'node_modules');
  const dest = join(nm, ...pkg.name.split('/'));
  mkdirSync(dest, {recursive: true});
  execFileSync('tar', ['-xzf', join(tmp, filename), '-C', dest, '--strip-components=1']);
  const files = walk(dest).map((f) => relative(dest, f));

  // 1. contents
  for (const f of files) {
    if (/\.(ts|tsx|mts|cts)$/.test(f) && !/\.d\.ts$/.test(f) && !f.startsWith('templates/')) problems.push(`TypeScript source in tarball: ${f}`);
    if (/(^|\/)(test|examples)\/|\.test\.|(^|\/)\.env/.test(f)) problems.push(`test/example/env file in tarball: ${f}`);
  }

  // 2. relative imports in shipped JS
  const SPEC = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]*)\1/g;
  for (const f of files.filter((f) => /\.(m?js|d\.ts)$/.test(f))) {
    for (const [, , spec] of readFileSync(join(dest, f), 'utf8').matchAll(SPEC)) {
      if (/\.tsx?$/.test(spec)) problems.push(`${f} imports TypeScript: ${spec}`);
      else if (!existsSync(resolve(dest, dirname(f), spec))) problems.push(`${f}: import ${spec} not in tarball`);
    }
  }

  // exports and bin targets exist
  const targets = Object.values(pkg.exports).flatMap((t) => (typeof t === 'string' ? [t] : Object.values(t)));
  for (const t of [...targets, ...Object.values(pkg.bin)]) if (!existsSync(join(dest, t))) problems.push(`exports/bin target missing: ${t}`);

  // dependencies: link the repo's installed copies next to the package
  for (const d of readdirSync(join(root, 'node_modules'))) {
    if (d.startsWith('.')) continue;
    if (d.startsWith('@')) {
      for (const s of readdirSync(join(root, 'node_modules', d))) if (`${d}/${s}` !== pkg.name) { mkdirSync(join(nm, d), {recursive: true}); if (!existsSync(join(nm, d, s))) symlinkSync(join(root, 'node_modules', d, s), join(nm, d, s)); }
    } else symlinkSync(join(root, 'node_modules', d), join(nm, d));
  }

  // 3. plain node imports every export
  const env = {...process.env, NODE_OPTIONS: ''};
  const subpaths = Object.keys(pkg.exports).filter((k) => k !== './package.json');
  for (const sp of subpaths) {
    const spec = sp === '.' ? pkg.name : `${pkg.name}/${sp.slice(2)}`;
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const m = await import(${JSON.stringify(spec)}); if (!Object.keys(m).length) throw new Error('no exports');`], {cwd: join(tmp, 'consumer'), env, encoding: 'utf8'});
    if (r.status !== 0) problems.push(`plain node cannot import ${spec}:\n${(r.stderr || '').trim().split('\n').slice(0, 6).join('\n')}`);
    else console.log(`ok  import ${spec}`);
  }

  // 4. the bin runs (it registers tsx only for the channel's own TypeScript)
  const vp = join(dest, pkg.bin.vp);
  for (const args of [['channel'], ['validate', 'hello']]) {
    const r = spawnSync(process.execPath, [vp, '--channel', join(root, 'examples/minimal'), ...args], {env, encoding: 'utf8'});
    if (r.status !== 0) problems.push(`vp ${args.join(' ')} failed:\n${(r.stderr || r.stdout).trim().split('\n').slice(0, 6).join('\n')}`);
    else console.log(`ok  vp ${args.join(' ')}`);
  }

  // 5. a new channel from the shipped template works with the shipped CLI (it resolves the package from consumer/node_modules)
  const fresh = join(tmp, 'consumer', 'fresh-channel');
  const made = spawnSync(process.execPath, [vp, 'create-channel', fresh, '--yes', '--name', 'Pack Check', '--languages', 'en,es', '--made-for-kids', 'no', '--ai-use', 'no'], {env, encoding: 'utf8'});
  if (made.status !== 0) problems.push(`vp create-channel failed:\n${(made.stderr || made.stdout).trim().split('\n').slice(0, 6).join('\n')}`);
  else for (const args of [['channel'], ['validate', 'hello'], ['check', 'hello']]) {
    const r = spawnSync(process.execPath, [vp, '--channel', fresh, ...args], {env, encoding: 'utf8'});
    if (r.status !== 0) problems.push(`new channel: vp ${args.join(' ')} failed:\n${(r.stderr || r.stdout).trim().split('\n').slice(0, 8).join('\n')}`);
    else console.log(`ok  new channel: vp ${args.join(' ')}`);
  }

  console.log(`${filename}: ${files.length} files`);
} finally {
  if (!process.argv.includes('--keep')) rmSync(tmp, {recursive: true, force: true});
  else console.log(`kept ${tmp}`);
}

if (problems.length) {
  console.error(`\npack check FAILED (${problems.length}):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('pack check passed: no TypeScript at runtime');
