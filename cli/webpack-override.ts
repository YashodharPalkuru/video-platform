// Packages linked with file: (a sibling design-studio clone, this platform) resolve imports from THEIR node_modules,
// which would load a second React/Remotion: hooks and contexts would break. Pin shared libraries to the channel's copies.
import path from 'node:path';
import type {WebpackOverrideFn} from '@remotion/bundler';

import {existsSync} from 'node:fs';

const SHARED = ['react', 'react-dom', 'remotion', '@remotion/three', '@remotion/fonts', '@remotion/media-utils', 'three', '@react-three/fiber', 'maplibre-gl', 'zod'];

/** Use in the channel's remotion.config.ts too: Config.overrideWebpackConfig(makeWebpackOverride()). */
export const makeWebpackOverride = (extra: string[] = []): WebpackOverrideFn => (config) => {
  const nm = path.resolve(process.cwd(), 'node_modules');
  const alias = Object.fromEntries([...SHARED, ...extra].filter((m) => existsSync(path.join(nm, m))).map((m) => [m, path.join(nm, m)]));
  return {...config, resolve: {...config.resolve, alias: {...(config.resolve?.alias as object), ...alias}}};
};
