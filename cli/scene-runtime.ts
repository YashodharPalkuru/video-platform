/**
 * Render a channel's scene composition (scenes/, a Remotion project) to PNG frames with the platform's own Remotion and
 * packages: for a channel folder from the store, whose scenes/ has code but no install of its own (src/store/runtime.ts).
 * Same output as `remotion render <entry> <comp> <dir> --sequence --image-format=png`: <dir>/element-NN.png.
 */
import {rmSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {bundle} from '@remotion/bundler';
import {getCompositions, renderFrames, selectComposition} from '@remotion/renderer';
import {browserExecutable, chromiumOptions} from './remotion';
import {makeWebpackOverride} from './webpack-override';

const SCENE_SHARED = ['three', '@react-three/fiber', '@remotion/three'];

export type SceneRender = {proj: string; entry: string; comp: string; outDir: string; props: Record<string, unknown>; concurrency?: number; scale?: number};

/** Bundle once per project per process. */
const bundles = new Map<string, Promise<string>>();
const bundleOf = (proj: string, entry: string) => {
  const k = resolve(proj, entry);
  if (!bundles.has(k)) {
    // Imports resolve to the channel folder's node_modules links (the platform's packages): one React, one Remotion.
    const b = bundle({entryPoint: k, publicDir: join(proj, 'public'), webpackOverride: makeWebpackOverride(SCENE_SHARED)});
    bundles.set(k, b);
    b.then((dir) => process.once('exit', () => rmSync(dir, {recursive: true, force: true })), () => undefined);
  }
  return bundles.get(k)!;
};

/** The ids of every scene the project has. */
export const sceneIds = async (proj: string, entry: string, props: Record<string, unknown>) =>
  (await getCompositions(await bundleOf(proj, entry), {inputProps: props, browserExecutable, chromiumOptions})).map((c) => c.id);

export const renderSceneSequence = async (o: SceneRender) => {
  const serveUrl = await bundleOf(o.proj, o.entry);
  const composition = await selectComposition({serveUrl, id: o.comp, inputProps: o.props, browserExecutable, chromiumOptions});
  const r = await renderFrames({
    serveUrl, composition, inputProps: o.props, outputDir: o.outDir, imageFormat: 'png', concurrency: o.concurrency ?? 4,
    browserExecutable, chromiumOptions, scale: o.scale ?? 1, onStart: () => undefined, onFrameUpdate: () => undefined,
  });
  return {frames: r.frameCount};
};
