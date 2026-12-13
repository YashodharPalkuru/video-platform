// Packages linked with file: (a sibling design-studio clone, this platform) resolve imports from THEIR node_modules,
// which would load a second React/Remotion: hooks and contexts would break. Pin shared libraries to the channel's copies.
import path from 'node:path';
import type {WebpackOverrideFn} from '@remotion/bundler';

import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

/**
 * Render with the platform that is running, not the copy the channel installed. On 13 Dec 2026 the studio ran platform
 * 0.8.0 (gates, Visuals skill, schema with scene grounds) while renders bundled the channel's installed 0.4.0, which
 * rejected a storyboard 0.8.0 had validated (meta.theme required). One platform for check and render.
 * Set VP_RENDER_INSTALLED=1 to render with the channel's installed copy instead.
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SELF: Record<string, string> = {
  '@studio/video-platform$': 'src/index.ts',
  '@studio/video-platform/schema$': 'src/schema/storyboard.ts',
  '@studio/video-platform/render$': 'src/render/createVideo.tsx',
  '@studio/video-platform/assets$': 'src/assets/index.ts',
};
const selfAlias = () => (process.env.VP_RENDER_INSTALLED || !existsSync(path.join(ROOT, 'src/render/createVideo.tsx')) ? {}
  : Object.fromEntries(Object.entries(SELF).map(([k, f]) => [k, path.join(ROOT, f)])));

const SHARED = ['react', 'react-dom', 'remotion', '@remotion/three', '@remotion/fonts', '@remotion/media-utils', 'three', '@react-three/fiber', 'maplibre-gl', 'zod'];

/** Use in the channel's remotion.config.ts too: Config.overrideWebpackConfig(makeWebpackOverride()). */
export const makeWebpackOverride = (extra: string[] = []): WebpackOverrideFn => (config) => {
  const nm = path.resolve(process.cwd(), 'node_modules');
  const alias = Object.fromEntries([...SHARED, ...extra].filter((m) => existsSync(path.join(nm, m))).map((m) => [m, path.join(nm, m)]));
  return {...config, resolve: {...config.resolve, alias: {...(config.resolve?.alias as object), ...alias, ...selfAlias()}}};
};
