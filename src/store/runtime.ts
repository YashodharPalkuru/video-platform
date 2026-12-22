/**
 * Channel runtime from the platform (Node only): a channel folder pulled from the store (vp pull) has no package.json,
 * node_modules or Remotion entry of its own. ensureRuntime gives it what rendering needs, all from the platform:
 *
 *   package.json             {"type": "module"} only: no dependencies of its own
 *   node_modules/            links to the platform's own packages (react, remotion, three …) + a shim of the platform
 *                            itself (@studio/video-platform -> this checkout's src). Marked by node_modules/.vp-runtime.
 *   remotion/index.tsx       the Remotion entry, made from templates/channel with the channel's languages
 *   remotion/registry.tsx    the template registry, only when the channel stored none of its own
 *   scenes/node_modules/     the same links, when the channel has a scenes/ project (its code is stored, its packages are not)
 *
 * One copy of each library for check and render, and the same versions the platform tests with. A folder that has its
 * own node_modules (a channel repo) is left as it is. Every file written here is local only (FILE_MAP: generated/local).
 */
import {createHash} from 'node:crypto';
import {existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname, join, relative, sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parse} from 'yaml';
import {platformRoot} from '../scaffold/channel';
import {KIT_PEERS, ownBin} from '../scaffold/scenes';

export const RUNTIME_MARK = '.vp-runtime';
/** Files ensureRuntime wrote, with their sha256: push skips them while they are unchanged (they are not the channel's). */
export const GENERATED = '.vp-generated.json';
const sha = (b: string | Uint8Array) => createHash('sha256').update(b).digest('hex');
export const readGenerated = (dir: string): Record<string, string> => {
  try { return JSON.parse(readFileSync(join(dir, GENERATED), 'utf8')) as Record<string, string>; } catch { return {}; }
};

/** The folder the platform's packages are installed in (its own node_modules, or the one it is hoisted into). */
export const platformModules = (root = platformRoot()) =>
  dirname(dirname(createRequire(join(root, 'package.json')).resolve('remotion/package.json')));

/** The platform's entry points, as a package the channel's code can import (`@studio/video-platform/render` …). */
const SHIM: Record<string, string> = {
  '.': 'src/index.ts', './schema': 'src/schema/storyboard.ts', './render': 'src/render/createVideo.tsx', './assets': 'src/assets/index.ts',
  './ledger': 'src/ledger/index.ts', './queue': 'src/queue/index.ts', './webpack': 'cli/webpack-override.ts',
};

const isFarm = (nm: string) => existsSync(join(nm, RUNTIME_MARK));
const link = (target: string, at: string) => {
  try { if (lstatSync(at)) rmSync(at, {recursive: true, force: true}); } catch { /* not there */ }
  symlinkSync(target, at, process.platform === 'win32' ? 'junction' : undefined);
};

/**
 * Empty a node_modules of links, except the packages installed into it that the platform does not have: the video kit
 * (vp scenes setup --kit) needs a token to install, and a studio restart rebuilds the links.
 */
const clearLinks = (nm: string, src: string) => {
  const version = (d: string) => { try { return (JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')) as {version?: string}).version; } catch { return undefined; } };
  const drop = (at: string, from: string) => {
    if (lstatSync(at).isSymbolicLink() || (existsSync(from) && !keepOwn(at, version(at), version(from)))) rmSync(at, {recursive: true, force: true});
  };
  // The kit pins its own three.js: a version of those the platform does not have stays too.
  const keepOwn = (at: string, own?: string, theirs?: string) => own !== theirs && Object.keys(KIT_PEERS).includes(relative(nm, at).split(sep).join('/'));
  if (!existsSync(nm)) return;
  for (const e of readdirSync(nm)) {
    if (e.startsWith('.')) rmSync(join(nm, e), {recursive: true, force: true});
    else if (e.startsWith('@') && !lstatSync(join(nm, e)).isSymbolicLink()) { for (const p of readdirSync(join(nm, e))) drop(join(nm, e, p), join(src, e, p)); }
    else drop(join(nm, e), join(src, e));
  }
};

/** (Re)build a node_modules of links to the platform's packages. Never touches a node_modules the channel installed. */
export const linkModules = (nm: string, root = platformRoot(), src = platformModules(root)) => {
  if (existsSync(nm) && !isFarm(nm)) return false;
  // Remotion's browser (about 460 MB) lives in node_modules/.remotion of the folder that renders. One shared copy in the
  // platform's node_modules, linked into every channel: downloaded once, and not lost when the links are rebuilt.
  const shared = join(src, '.remotion'), own = join(nm, '.remotion');
  // A browser a channel downloaded before (its own folder, not the link) becomes the shared one if there is none yet.
  try {
    if (!lstatSync(own).isSymbolicLink() && !existsSync(join(shared, 'chrome-headless-shell'))) { rmSync(shared, {recursive: true, force: true}); renameSync(own, shared); }
  } catch { /* none here, or another disk: it downloads again on first render */ }
  mkdirSync(shared, {recursive: true});
  clearLinks(nm, src);
  mkdirSync(nm, {recursive: true});
  for (const e of readdirSync(src, {withFileTypes: true})) {
    if (e.name.startsWith('.') && e.name !== '.remotion') continue;
    if (e.name.startsWith('@')) {
      mkdirSync(join(nm, e.name), {recursive: true});
      for (const p of readdirSync(join(src, e.name))) if (!existsSync(join(nm, e.name, p))) link(join(src, e.name, p), join(nm, e.name, p));
    } else if (!existsSync(join(nm, e.name))) link(join(src, e.name), join(nm, e.name));
  }
  ownBin(nm, join(src, '.bin'));
  // The platform itself, from this checkout's source (selfAlias in the webpack override does the same for bundles).
  const self = join(nm, '@studio', 'video-platform');
  rmSync(self, {recursive: true, force: true});
  mkdirSync(self, {recursive: true});
  const exports: Record<string, string> = {};
  for (const [k, f] of Object.entries(SHIM)) {
    const name = k === '.' ? 'index' : k.slice(2);
    const file = `${name}.${f.endsWith('.tsx') ? 'tsx' : 'ts'}`;
    writeFileSync(join(self, file), `export * from '${pathToFileURL(join(root, f)).href}';\n`);
    exports[k] = `./${file}`;
  }
  writeFileSync(join(self, 'package.json'), JSON.stringify({name: '@studio/video-platform', private: true, type: 'module', exports}, null, 2) + '\n');
  writeFileSync(join(nm, RUNTIME_MARK), JSON.stringify({platform: root, modules: src, at: new Date().toISOString()}, null, 2) + '\n');
  return true;
};

/** The template Remotion entry for these languages (the same text vp create-channel writes). */
export const entrySource = (languages: string[], sample: string, root = platformRoot()) =>
  readFileSync(join(root, 'templates', 'channel', 'remotion', 'index.tsx.tmpl'), 'utf8')
    .replace('{{languages_json}}', JSON.stringify(languages))
    .replace("'../videos/hello/storyboard.json'", `'${sample}'`);

export type RuntimeResult = {mode: 'platform' | 'repo'; wrote: string[]};

/**
 * A channel repo, not a folder pulled from the store: it has git, its own installed node_modules, or its own
 * package.json (not the one written here). Left alone, installed or not.
 */
export const isChannelRepo = (dir: string) => {
  const nm = join(dir, 'node_modules');
  if (existsSync(join(dir, '.git')) || (existsSync(nm) && !isFarm(nm))) return true;
  const pkg = join(dir, 'package.json');
  if (!existsSync(pkg)) return false;
  try { return !(JSON.parse(readFileSync(pkg, 'utf8')) as {vpRuntime?: unknown}).vpRuntime; } catch { return true; }
};

/** Give a channel folder the platform's runtime. A channel repo (isChannelRepo) is left alone. */
export const ensureRuntime = (dir: string, root = platformRoot()): RuntimeResult => {
  if (isChannelRepo(dir)) return {mode: 'repo', wrote: []};
  const nm = join(dir, 'node_modules');
  const wrote: string[] = [];
  const generated = readGenerated(dir);
  /** Write a generated file. JSX needs .tsx: a .ts path gets the code in a .tsx beside it and re-exports it. */
  const put = (rel: string, text: string) => {
    const files: [string, string][] = rel.endsWith('.ts') && /<[A-Za-z]/.test(text)
      ? [[rel.replace(/\.ts$/, '.tsx'), text], [rel, `export * from './${rel.split('/').pop()!.replace(/\.ts$/, '.tsx')}';\n`]]
      : [[rel, text]];
    for (const [r, t] of files) {
      const f = join(dir, ...r.split('/'));
      if (existsSync(f) && readFileSync(f, 'utf8') === t) continue;
      mkdirSync(dirname(f), {recursive: true});
      writeFileSync(f, t);
      generated[r] = sha(t);
      wrote.push(r);
    }
  };
  linkModules(nm, root); wrote.push('node_modules/');
  // ESM, like a channel repo: no dependencies here (they come from the platform), only the module type.
  const pkg = join(dir, 'package.json');
  if (!existsSync(pkg)) { writeFileSync(pkg, JSON.stringify({private: true, type: 'module', vpRuntime: 'written by the platform (vp store runtime): packages come from the platform'}, null, 2) + '\n'); wrote.push('package.json'); }
  const ch = (parse(readFileSync(join(dir, 'channel.yaml'), 'utf8')) ?? {}) as {languages?: string[]; remotion?: {entry?: string; registry?: string}};
  const entry = ch.remotion?.entry ?? 'remotion/index.ts';
  const registry = ch.remotion?.registry ?? 'remotion/registry.ts';
  // The channel's own registry (stored) wins; the template one is only for a channel that has none.
  const regFile = join(dir, registry);
  const ownRegistry = existsSync(regFile) && (generated[registry] === undefined || sha(readFileSync(regFile)) !== generated[registry]);
  if (ownRegistry) delete generated[registry]; // edited (or pulled from the store): the channel's own, never replaced
  else put(registry, readFileSync(join(root, 'templates', 'channel', 'remotion', 'registry.tsx'), 'utf8'));
  // The entry imports a sample storyboard for Remotion Studio: the channel's hello video, or the platform's own.
  const entryFile = entry.endsWith('.ts') ? entry.replace(/\.ts$/, '.tsx') : entry;
  let sample = relative(dirname(join(dir, entryFile)), join(dir, 'videos', 'hello', 'storyboard.json')).split('\\').join('/');
  if (!existsSync(join(dir, 'videos', 'hello', 'storyboard.json'))) {
    const base = (ch.languages ?? ['en'])[0];
    put(`${dirname(entry)}/sample.json`, readFileSync(join(root, 'templates', 'channel', 'videos', 'hello', 'storyboard.json.tmpl'), 'utf8')
      .replaceAll('{{base}}', base).replaceAll('{{name_text}}', 'Sample'));
    sample = './sample.json';
  }
  put(entry, entrySource(ch.languages ?? ['en'], sample.startsWith('.') ? sample : `./${sample}`, root));
  writeFileSync(join(dir, GENERATED), JSON.stringify(generated, null, 2) + '\n');
  if (existsSync(join(dir, 'scenes', 'package.json')) && linkModules(join(dir, 'scenes', 'node_modules'), root)) wrote.push('scenes/node_modules/');
  return {mode: 'platform', wrote};
};
