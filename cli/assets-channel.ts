/** Channel glue for line-art assets: the store at channel.yaml assets.dir, and every asset name a storyboard may use. */
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {AssetStore} from '../src/assets/store';
import {loadChannel} from './channel';

export const assetStore = () => { const ch = loadChannel(); return new AssetStore(resolve(ch.assets.dir), ch.assets); };

/**
 * Names that resolve: the channel's saved assets plus the kit's, when the registry module exports `iconNames`
 * (e.g. `export {ICON_NAMES as iconNames} from '@studio/video-core'`). kit = false when the registry does not say.
 */
export async function knownAssetNames(): Promise<{names: Set<string>; kit: boolean}> {
  const ch = loadChannel();
  const names = new Set(Object.keys(assetStore().index()));
  const file = resolve(ch.remotion.registry);
  let kit = false;
  if (existsSync(file)) {
    let mod: {iconNames?: unknown};
    try { mod = await import(pathToFileURL(file).href); } catch (e) { throw new Error(`could not load ${ch.remotion.registry} to read iconNames: ${(e as Error).message.split('\n')[0]}`); }
    if (Array.isArray(mod.iconNames)) { kit = true; for (const n of mod.iconNames) names.add(String(n)); }
  }
  return {names, kit};
}
