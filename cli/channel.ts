/** Load and validate channel.yaml from the channel root (cwd, or --channel <dir> which chdirs first). */
import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parse} from 'yaml';
import {Channel} from '../src/schema/channel';
import {configureQuantities} from '../src/engine/quantities';
import type {Registry} from '../src/engine/validate';

let cached: Channel | null = null;

export const loadChannel = (dir = process.cwd()): Channel => {
  if (cached) return cached;
  const file = ['channel.yaml', 'channel.yml'].map((f) => resolve(dir, f)).find(existsSync);
  if (!file) throw new Error(`no channel.yaml in ${dir}. Run vp from a channel repo, or pass --channel <dir>.`);
  const r = Channel.safeParse(parse(readFileSync(file, 'utf8')));
  if (!r.success) throw new Error(`channel.yaml is invalid:\n${r.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}`);
  cached = r.data;
  configureQuantities({units: cached.units, locales: cached.locales, country: cached.audience.country});
  return cached;
};

/** The channel's component registry (validate needs the prop schemas). */
export const loadRegistry = async (ch = loadChannel()): Promise<Registry> => {
  const file = resolve(ch.remotion.registry);
  if (!existsSync(file)) throw new Error(`registry ${ch.remotion.registry} not found (channel.yaml remotion.registry)`);
  let mod;
  try {
    mod = await import(pathToFileURL(file).href);
  } catch (e) {
    const pkg = resolve('package.json');
    const esm = existsSync(pkg) && JSON.parse(readFileSync(pkg, 'utf8')).type === 'module';
    if (!esm) throw new Error(`${(e as Error).message}\nHint: the channel's package.json needs "type": "module" (kits like video-core are ES modules).`);
    throw e;
  }
  if (!mod.registry) throw new Error(`${ch.remotion.registry} must export \`registry\``);
  return mod.registry as Registry;
};

/** Channel paths (relative to the channel root). */
export const PUBLIC = () => loadChannel().remotion.publicDir;
export const OUT = () => loadChannel().paths.out;

/** A storyboard argument: a .json path, or a video slug -> <videos>/<slug>/storyboard.json. */
export const storyboardPath = (arg: string) => (arg.endsWith('.json') ? arg : `${loadChannel().paths.videos}/${arg}/storyboard.json`);
