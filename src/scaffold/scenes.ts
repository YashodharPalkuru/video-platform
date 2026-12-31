/**
 * The channel's scenes project: one Remotion project per channel (scenes/, or channel.yaml explainer.scenes) that
 * renders shots written as code (comic panels, 3D) to frames. Setup makes it ready in one go, so the first render in a
 * video never stops to install packages or download Remotion's browser (Chrome Headless Shell, about 460 MB):
 *   1. the project, from templates/scenes (or a format's project) when there is none
 *   2. 3D packages (three.js, @react-three/fiber, @remotion/three) when asked, pinned to the project's Remotion
 *   3. the platform's video kit (@studio/video-core, video-math, video-geo from GitHub Packages) when asked, with the
 *      exact peer versions the kit was built against, so maths, maps, 3D surfaces and physics never need a later install
 *   4. npm install when a package in package.json is not in node_modules
 *   5. `remotion browser ensure`
 * `scenesState` only looks; `ensureScenes` changes the project and runs npm.
 */
import {spawnSync} from 'node:child_process';
import {cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {join, relative, resolve} from 'node:path';

/** Where a channel keeps its scenes project. */
export const scenesDir = (root: string, ch: unknown) => resolve(root, (ch as {explainer?: {scenes?: string}})?.explainer?.scenes ?? 'scenes');

/** The channel's media folder (<remotion.publicDir>/<media.dir>) as the scenes project's public/<media.dir>, so a shot's
 *  "media/<file>" (images, hero) draws in its scene: a link, kept pointing at the channel's folder. A real folder already
 *  there is left alone and gets the channel's files copied in (existing files kept). Returns what it did. */
export const linkSceneMedia = (proj: string, publicDir: string, mediaDir = 'media'): 'linked' | 'kept' | 'copied' | 'none' => {
  const from = resolve(publicDir, mediaDir), to = join(proj, 'public', mediaDir);
  if (!existsSync(from) || resolve(from) === resolve(to)) return 'none';
  let st; try { st = lstatSync(to); } catch { st = undefined; }
  if (st?.isSymbolicLink()) {
    if (resolve(join(proj, 'public'), readlinkSync(to)) === from) return 'kept';
    rmSync(to, {force: true});
  } else if (st) {
    cpSync(from, to, {recursive: true, force: false, errorOnExist: false});
    return 'copied';
  }
  mkdirSync(join(proj, 'public'), {recursive: true});
  // A relative link keeps working when the channel folder moves; Windows takes a junction (absolute, no admin needed).
  if (process.platform === 'win32') symlinkSync(from, to, 'junction'); else symlinkSync(relative(join(proj, 'public'), from), to, 'dir');
  return 'linked';
};

/** Packages a 3D scene needs. @remotion/three takes the project's Remotion version. */
export const THREE_D = {three: '^0.187.0', '@react-three/fiber': '^8.18.0', '@react-three/postprocessing': '^2.19.1', postprocessing: '^6.39.6'} as const;
export const THREE_D_DEV = {'@types/three': '^0.187.0'} as const;

/** The video kit (design-studio packages/video), published to GitHub Packages under the platform's owner scope and
 *  installed under the @studio/* names its code imports. 0.10.0 is the first with WarpGrid, Surface3D and physics;
 *  0.11.0 the first with the style library (@studio/video-core/styles: 24 styles, 48 scenes); 0.12.0 adds the
 *  finish layer, StyleSequence joins and the hero slot, and the circuit-flow / holo-spec / dark-report names; 0.13 adds the comic library style
 *  (reading-row, big-word, side-by-side, ink-count) and its inked presenter; 0.14 rebuilds circuit-flow (power-path), blueprint-cutaway,
 *  holo-spec and screen-walkthrough; 0.14.1 gives comic reading-row a real page layout and bigger props; 0.14.2 is round 2 of circuit-flow, blueprint-cutaway, holo-spec and screen-walkthrough; 0.15.0 adds the silhouette-beat, manga-action, scale-zoom and word-flash scenes; 0.16.0 adds the version-swap, state-takeover, ruler-at-scale and timestamp-tags signature scenes; 0.17.0 adds signature scenes on real material for map-story, metro-map, archive-table and laser-scan, plus layer-lift, map-board, spotlight-freeze and three holo-spec scenes; 0.18.0 adds signature scenes for print-scroll, history-comic, neon-sign and secret-agent, a look pass with real heroes for painted, line-art, lowpoly-world and pixel-diorama, and hero drawings through images for manga-action and history-comic; 0.19.0 adds the kit fonts Noto Serif, Alegreya SC, Alegreya Sans and Anton (print-scroll, history-comic, manga-action use them); 0.19.1 lets comic ink-count items and screen-walkthrough tasks name their prop or tag; 0.19.2 fits the manga-action and history-comic hero pictures to their poses; 0.19.3-0.19.4 add photo heroes for heat-vision and swiss-grid, keep screen-walkthrough windows framed and give blueprint-cutaway drafting paper; 0.20.0 adds the pace prop on library scenes, a 40 px orbit-view HUD, the silhouette-beat epic cast and Telugu spacing fixes; 0.20.1 finishes the print-scroll and painted look passes; 0.21.0 adds four styles: crayon-book, shadow-puppet, sketch-note and cheriyal-scroll; 0.21.1-0.21.2 lift them (puppet hide and glowing holes, cheriyal paint finish and four-armed god, crayon mango and lettering, sketch tints); 0.22.0 lets them take pictures (leather puppets, painted panels, a picture-book child, a real hand); 0.22.1 is overnight round A (circuit-flow trace layer, holo-spec floor and beam, screen-walkthrough wallpaper, sketch-note shading, picture scenery and figures for cheriyal, puppet and crayon) plus the Mac loop look fixes; 0.22.2 makes picture figures walk (cheriyal stride, puppet leg kicks); 0.22.3 adds the ink finish (hand-inked line boil, on for comic) and screen-walkthrough toolbar details; 0.22.4 puts blueprint-cutaway scenes on a drawing sheet with zone marks; 0.22.5 carries look fixes for tiny-world, scale-zoom, orbit-view, dark-report and swiss-grid; 0.22.6-0.22.8 add the scene lint and keep library text in frame and readable (40 px subs, captions and meters); 0.22.9 adds fitTitle (titles shrink or split into two lines); 0.22.10 fits long titles in more scenes and sets Telugu in Noto in circuit-flow, comic, blueprint-cutaway, holo-spec and screen-walkthrough; 0.22.11 does the same for five more styles and keeps Big Number decimals; 0.22.12 draws a shot's own photos given as media/<file> paths and drops the Radar Find demo readout under a real title; 0.22.13 sets Telugu and Hindi titles a fifth larger; 0.22.14 fits long titles in five more scenes; 0.22.15 does the same for print-scroll and history-comic; 0.22.16 finishes the sketch-note arrow-chain write-on before the shot ends; 0.22.17 fits Telugu titles in word-flash and neon-sign; 0.22.18 fits long titles in dossier, silhouette-walk and canopy-peel; 0.22.19 in scope-wave and the scale-zoom labels; 0.22.20 fixes the dark-report date-stamp year, photo and labels; 0.22.21 locks the radar-find contact at 1.4 s; 0.22.22 drops the slow-push-quote black band; 0.22.23 lets radar-find take images (a dim map under the scope); 0.22.24 sets the orbit-view zoom-to-site picture at true size; 0.22.25 lifts chart-story bar-build (round grid, decimals, hot-bar lean-in); 0.22.26 lifts heat-vision heat-compare; 0.22.27 fits the swiss-grid big-number beside its picture; 0.22.28 lifts heat-vision heat-reveal; 0.22.29 blends the orbit-view zoom ground into the photo; 0.22.30 prints the swiss-grid chapter photo in the page's inks; 0.22.31 gives the dark-report date-stamp a night tone; 0.22.32 adds heat-vision scan-to-heat; 0.22.33 draws chart-story line-reveal's year axis; 0.22.34 puts chart-story on a printed page; 0.22.35 settles the range-line distance mid-line; 0.22.36 screens the swiss-grid big-number photo in halftone; 0.22.37 blooms the radar-find contact behind curved glass; 0.22.38 sets the orbit-view HUD type; 0.22.39 dollies neon-sign through the rain; 0.22.40 rides the metro-map line into the drop; 0.22.41 lifts heat plumes in heat-compare; 0.22.42 lets pixel-diorama figures breathe; 0.22.43 snaps the zoom-to-site lens; 0.22.44 gives neon-sign and metro-map a hero photo; 0.22.45 shades the word-flash cel figure; 0.22.46 puts a hero photo in the secret-agent dossier; 0.22.47 gives the secret agent an eight-pose run; 0.22.48 moves the archive-table camera; 0.22.49 orbits the laser-scan camera; 0.22.50 letters the manga panel page; 0.22.51 fixes the archive-table type; 0.22.52 fits the laser-scan readings; 0.22.53 moves the archive-table lens and loupe; 0.23.0 adds the night-glow style (8 maths scenes, wide and tall); 0.23.1 moves the manga quiet panel; 0.23.2 turns the laser-scan point cloud; 0.23.3 coats the spy agent; 0.23.4 eases the metro-map camera; 0.23.5 draws the neon wires; 0.23.6 lights straight circuit traces and lints flat glows; 0.23.7 walks a passer-by under the neon signs; 0.23.8 runs a train on the metro line; 0.23.9 moves the neon-sign camera; 0.23.10 reframes the metro-map ends; 0.23.11 walks a passer-by under the cracking sign; 0.23.12 runs a train under the river; 0.23.13 rests the comic timeline on whole cards; 0.23.14 sizes the comic strip speech; 0.23.15 haloes the map-story city names; 0.23.16 wraps long map-story names; 0.23.17 sails a ferry over the trench; 0.24.0 adds night-glow speed-dial, tiny-steps and strips-add, and the `beats` prop; 0.24.1 brings the pixel-diorama camera down the lane; 0.24.2 fits history-comic captions and titles; 0.24.3 gives the history-comic panel strip cut-paper puppets; 0.24.4 walks a puppet along the history-comic timeline; 0.24.5 labels every line-art you-dot stop by 4 s and walks the timeline puppet behind the cards; 0.24.6 puts line art on a drafting sheet; 0.24.7 gives line art two type voices; 0.24.8 settles the map-story line-ignites camera closer; 0.24.9 adds the old mill to the pixel-diorama walk; 0.25.0 adds the scope-maths epicycles scene; 0.26.0 adds the scope-maths cursor-measure scene; 0.27.0 adds scope-maths knob-zoom and text-to-shape; 0.28.0 adds the swiss-grid the-exception scene; 0.29.0 adds swiss-grid knife-delete and programme; 0.29.1 prints swiss-grid on a press; 0.29.2 adds swiss-grid red tints; 0.30.0 adds chart-story one-mark, empty-cell, break-frame and morph; 0.30.1 shades the chart-story pencil and adds graphite; 0.31.0 adds dark-report radial-ping, rewrite-time and motion-echo; 0.31.1 rules the dark-report column and grades it noir; 0.31.2 spaces dark-report labels and adds halation; 0.31.3 gives dark-report instruments depth and keeps ring labels in frame; 0.32.0 adds heat-vision travelling-split and isotherm-alarm; 0.32.1 gives heat-vision spot-meter tags, a lens vignette and heat masked to the object; 0.32.2 sets heat-vision photos in the cold third of the iron palette; 0.33.0 adds orbit-view time-rings and colour-returns; 0.33.1 parcels the orbit-view ground into fields and draws forest as canopy; 0.33.2 flips the colour-returns reading tag to the side with room; 0.33.3 adds a valley section to map-story line-ignites; 0.33.4 sets pixel-diorama in one type family (carved caps, book text); 0.33.5 has the pixel-diorama carrier light each lane lamp, at a cost in oil; 0.33.6 sets orbit-view place names and readings in the grotesque and opens imagery-dive past blank tile edges; 0.33.7 plays manga-action panel-burst through and wraps slammed titles; 0.33.8 lets word-flash draw its figure from three drawings (images); 0.33.9 sets archive-table card sources at 40 px and fits the reading to its card; 0.33.10 fits metro-map callouts and lifts small type in map-story, history-comic and laser-scan; 0.33.11 widens the history-comic layered place name; 0.33.12 ends the last import cycle in the kit and fixes Telugu in neon-sign and dark-report; 0.33.13 sets Indic solid in five more styles; 0.33.14 in Silhouette Beat and Secret Agent; 0.33.15 keeps long Metro Map callouts in the shot; 0.33.16 moves silhouette-count into the sunset world; 0.33.17 moves silhouette-walk there too; 0.33.18 keeps Manga Telugu sound effects whole and wraps Maths Scope sub lines; 0.33.19 keeps Manga panel-burst moving; 0.33.20 sets Print Scroll boards against the parallax; 0.33.21 cuts the Secret Agent figure from two papers; 0.33.22 moves point-sweep onto the real survey; 0.33.23 keeps comic-timeline cards whole; 0.33.24 ends Chart Story morph clean; 0.33.25 keeps the scope-wave reading clear of its readout; 0.33.26 moves neon-title onto the night street; 0.33.27 moves island-orbit and tiny-build into the 3D village; 0.33.28 furnishes the travelling-split room; 0.33.29 gives radial-ping a shore and fits long slow-push quotes; 0.33.30 moves pixel-walk and quest-map into the night village; 0.33.31 draws the time-rings plates; 0.33.32 gives knife-delete its big figure; 0.33.33 moves the Metro Map network scenes onto the printed sheet; 0.33.34 draws out Line Art you-dot; 0.33.35 puts Map Story route-draw and region-fill on a lit India board; 0.33.36 runs Metro Map trains on the finished lines; 0.33.37 keeps Line Art held frames moving; 0.33.38 keeps Map Story held frames moving; 0.33.39 brings the Dark Report port and held arm to life; 0.33.40 keeps the Heat Vision spot meter hopping; 0.33.41 keeps Pixel Diorama shadows-swing moving; 0.33.42 keeps Chart Story empty-cell and break-frame moving; 0.33.43 turns the Secret Agent vault hold into the job; 0.33.44 walks the Archive Table loupe print to print; 0.33.45 keeps the Neon Sign title street alive; 0.33.46 replays the Orbit View shore as a time-lapse; 0.33.47 walks the Swiss Grid shorter flow after the cut; 0.33.48 rebuilds Print Scroll paper-scroll in the woodcut valley; 0.33.49 rebuilds the History Comic timeline on the printed old map; 0.33.50 rebuilds Laser Scan scan-measure on the relief grid; 0.33.51 rebuilds Scale Zoom size-compare in the night-blue world; 0.33.52 gives Silhouette Beat people drawn anatomy; 0.33.53 rebuilds Manga Action speed-lines-hit as a panel that reads pictures; 0.33.54 turns Lowpoly World one-among-many to dusk; 0.33.55 runs the Lowpoly World light-as-clock day; 0.33.56 moves figures and vehicles inside the Painted pictures; 0.33.57 gives the Painted storyteller a gesture and a nod; 0.33.58 pulls the Print Scroll press-reveal as a woodblock print; 0.33.59 drifts the lit Print Scroll lamps downstream; 0.33.60 moves the size ladder into Scale Zoom's own world; 0.33.61 rolls the Scale Zoom coin in and fits long labels; 0.33.62 moves the panel strip into History Comic's own world; 0.33.63 walks the History Comic rulers in and out of layer-on-layer; 0.33.64 has someone work the Line Art hand pump; 0.33.65 stands the Line Art count on a heritage board. */
export const KIT_VERSION = '0.33.65';
export const KIT = ['video-core', 'video-math', 'video-geo'] as const;
/** The kit pins these peers exactly (design-studio packages/video/package.json); other versions fail npm install.
 *  @remotion/fonts and @remotion/three take the project's Remotion version. */
export const KIT_PEERS = {three: '0.187.0', '@react-three/fiber': '8.18.0', 'maplibre-gl': '6.22.0'} as const;

type Pkg = {dependencies?: Record<string, string>; devDependencies?: Record<string, string>};
const readPkg = (dir: string): Pkg | null => { try { return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')); } catch { return null; } };
const deps = (p: Pkg) => ({...p.devDependencies, ...p.dependencies});

export type ScenesState = {
  dir: string;
  /** package.json with remotion in it */
  project: boolean;
  /** every package in package.json is in node_modules */
  installed: boolean;
  missing: string[];
  /** Remotion's browser is downloaded for this project */
  browser: boolean;
  threeD: boolean;
  /** the video kit is in package.json */
  kit: boolean;
};

/**
 * Remotion keeps its browser in node_modules/.remotion/chrome-headless-shell/<version>/<platform>/chrome-headless-shell-*
 * of the project. A failed download leaves the version folder with only download.lock, so look for the browser itself.
 */
export const browserReady = (dir: string) => {
  const b = join(dir, 'node_modules', '.remotion', 'chrome-headless-shell');
  const ls = (p: string) => { try { return readdirSync(p, {withFileTypes: true}); } catch { return []; } };
  return ls(b).some((v) => v.isDirectory() && ls(join(b, v.name)).some((p) => p.isDirectory() && ls(join(b, v.name, p.name)).some((x) => x.name.startsWith('chrome-headless-shell'))));
};

/** Whether an installed version meets a package.json range: exact, ^ and ~ (with an npm:alias@ prefix); any other
 *  form (a tag, *, a git or file link) is taken as met. */
export const satisfies = (version: string, range: string): boolean => {
  const r = range.replace(/^npm:(?:@[^/]+\/)?[^@]+@/, '').trim();
  const m = /^([\^~]?)(\d+)\.(\d+)\.(\d+)$/.exec(r), v = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!m) return true;
  if (!v) return false;
  const [a, b, c] = v.slice(1).map(Number), [x, y, z] = m.slice(2).map(Number);
  const atLeast = a !== x ? a > x : b !== y ? b > y : c >= z;
  if (m[1] === '') return a === x && b === y && c === z;
  if (m[1] === '~') return a === x && b === y && c >= z;
  return x > 0 ? a === x && atLeast : y > 0 ? a === 0 && b === y && c >= z : a === 0 && b === 0 && c === z;
};

export const scenesState = (dir: string): ScenesState => {
  const p = readPkg(dir);
  const all = p ? deps(p) : {};
  const project = !!p && 'remotion' in all;
  // Missing = not installed, or installed at a version the pin no longer takes (package.json moved to a newer kit).
  const missing = Object.entries(all).filter(([n, want]) => {
    const f = join(dir, 'node_modules', n, 'package.json');
    if (!existsSync(f)) return true;
    try { const v = JSON.parse(readFileSync(f, 'utf8')).version; return typeof v === 'string' && !satisfies(v, want); } catch { return true; }
  }).map(([n]) => n);
  return {dir, project, installed: project && missing.length === 0, missing, browser: project && browserReady(dir), threeD: '@remotion/three' in all && 'three' in all, kit: KIT.every((k) => `@studio/${k}` in all)};
};

/** Adds the 3D packages to package.json (keeps versions already there). True when it changed the file. */
export const addThreeD = (dir: string) => {
  const f = join(dir, 'package.json');
  const p = JSON.parse(readFileSync(f, 'utf8')) as Pkg;
  const remotion = deps(p).remotion ?? '4.0.549';
  const want: Record<string, string> = {...THREE_D, '@remotion/three': remotion.replace(/^[\^~]/, '')};
  let changed = false;
  p.dependencies ??= {};
  p.devDependencies ??= {};
  for (const [n, v] of Object.entries(want)) if (!deps(p)[n]) { p.dependencies[n] = v; changed = true; }
  for (const [n, v] of Object.entries(THREE_D_DEV)) if (!deps(p)[n]) { p.devDependencies[n] = v; changed = true; }
  if (changed) writeFileSync(f, JSON.stringify(p, null, 2) + '\n');
  return changed;
};

/**
 * Adds the video kit and the exact peers it needs (moving three.js and fiber to the kit's versions), and an .npmrc
 * that points the owner's scope at GitHub Packages (the token stays in the shell: GITHUB_PACKAGES_TOKEN). True when it
 * changed anything.
 */
export const addKit = (dir: string, scope: string, version = KIT_VERSION) => {
  addThreeD(dir);
  const f = join(dir, 'package.json');
  const p = JSON.parse(readFileSync(f, 'utf8')) as Pkg;
  const remotion = (deps(p).remotion ?? '4.0.549').replace(/^[\^~]/, '');
  const want: Record<string, string> = {
    ...Object.fromEntries(KIT.map((k) => [`@studio/${k}`, `npm:@${scope}/${k}@^${version}`])),
    ...KIT_PEERS, '@remotion/fonts': remotion, '@remotion/three': remotion,
  };
  let changed = false;
  p.dependencies ??= {};
  for (const [n, v] of Object.entries(want)) if (p.dependencies[n] !== v) { p.dependencies[n] = v; changed = true; }
  if (p.devDependencies?.['@types/three'] !== THREE_D_DEV['@types/three']) { p.devDependencies = {...p.devDependencies, ...THREE_D_DEV}; changed = true; }
  if (changed) writeFileSync(f, JSON.stringify(p, null, 2) + '\n');
  const rc = join(dir, '.npmrc');
  const line = `@${scope}:registry=https://npm.pkg.github.com`;
  const old = existsSync(rc) ? readFileSync(rc, 'utf8') : '';
  if (!old.includes(line)) {
    writeFileSync(rc, `${old}${old && !old.endsWith('\n') ? '\n' : ''}# The video kit comes from GitHub Packages; the token stays in your shell (GITHUB_PACKAGES_TOKEN, read:packages).\n${line}\n//npm.pkg.github.com/:_authToken=\${GITHUB_PACKAGES_TOKEN}\n`);
    changed = true;
  }
  return changed;
};

/** The project file that turns the kit's style library into one composition, StyleScene: a shot with `library`
 *  renders through it (vp explainer scenes passes {scene: "<style>/<id>", props}). */
export const LIBRARY_FILE = `/* Made by vp scenes setup --kit: the video kit's style library as one composition. A shot with "library":
   {"scene": "<style>/<id>", "props": {...}} renders through it; its "scene" names the frames folder. */
import React from 'react';
import {getInputProps} from 'remotion';
import {StyleScene as Kit} from '@studio/video-core/styles';

const StyleScene: React.FC = () => {
  const p = getInputProps() as {scene?: string; props?: Record<string, unknown>};
  return <Kit scene={p.scene ?? ''} props={p.props} />;
};
export const LIBRARY: Record<string, React.FC> = {StyleScene};
`;

/** Adds src/library.tsx and registers it in src/episodes.ts (once). True when it changed anything. */
export const addLibrary = (dir: string) => {
  let changed = false;
  const lib = join(dir, 'src', 'library.tsx'), eps = join(dir, 'src', 'episodes.ts');
  if (!existsSync(lib) && existsSync(join(dir, 'src'))) { writeFileSync(lib, LIBRARY_FILE); changed = true; }
  if (existsSync(eps)) {
    const e = readFileSync(eps, 'utf8');
    // The import is spelled from parts: the package build rewrites any literal relative import in this file.
    const spec = ['.', 'library'].join('/'), line = `import {LIBRARY} from '${spec}';`;
    if (!e.includes(line)) { writeFileSync(eps, `${e.replace(/\n*$/, '\n')}\n// The kit's style library (vp scenes setup --kit).\n${line}\nObject.assign(ALL, LIBRARY);\n`); changed = true; }
  }
  return changed;
};

/** The entry `vp explainer scenes` renders library shots from: StyleScene alone, so a library shot works in any scenes
 *  project, also one whose own Root does not list StyleScene, and nobody has to edit that Root. Rewritten when it differs. */
const LIBRARY_ENTRY = `/* Made by vp explainer scenes: renders shots with "library" (the kit's style library). Do not edit. */
import React from 'react';
import {Composition, getInputProps, registerRoot} from 'remotion';
import {StyleScene as Kit} from '@studio/video-core/styles';

const FPS = 30;
type P = {scene?: string; props?: Record<string, unknown>; duration?: number; size?: [number, number]};
const StyleScene: React.FC<P> = () => {
  const p = getInputProps() as P;
  return <Kit scene={p.scene ?? ''} props={p.props} />;
};
registerRoot(() => (
  <Composition id="StyleScene" component={StyleScene} fps={FPS} width={1920} height={1080} durationInFrames={5 * FPS} defaultProps={{duration: 5}}
    calculateMetadata={({props}) => ({durationInFrames: Math.max(1, Math.ceil((props.duration ?? 5) * FPS)), width: props.size?.[0] ?? 1920, height: props.size?.[1] ?? 1080})} />
));
`;
/** Library scenes can't render here: the project's packages are installed, the video kit is not. (Nothing installed at
 *  all says nothing: the render may run on another machine.) */
export const kitMissing = (dir: string) => existsSync(join(dir, 'node_modules')) && !existsSync(join(dir, 'node_modules', '@studio', 'video-core', 'package.json'));
/** Writes that entry; its path in the project, or undefined when the video kit is not installed there. */
export const libraryEntry = (dir: string): string | undefined => {
  if (!existsSync(join(dir, 'node_modules', '@studio', 'video-core', 'package.json'))) return undefined;
  const rel = 'src/studio-library-entry.tsx', f = join(dir, rel);
  if (!existsSync(f) || readFileSync(f, 'utf8') !== LIBRARY_ENTRY) { mkdirSync(join(dir, 'src'), {recursive: true}); writeFileSync(f, LIBRARY_ENTRY); }
  return rel;
};

/**
 * A node_modules of links gets a .bin folder of its own, filled from the platform's. As one link to the platform's
 * .bin, an npm install in the channel wrote its commands straight into the platform's install.
 */
export const ownBin = (nm: string, from: string) => {
  const at = join(nm, '.bin');
  rmSync(at, {recursive: true, force: true}); // a link: only the link goes
  // The entries are relative (../remotion/…): here they lead to this folder's own links.
  if (existsSync(from)) cpSync(from, at, {recursive: true, verbatimSymlinks: true});
};

const npm = () => (process.platform === 'win32' ? 'npm.cmd' : 'npm');
const remotionBin = (dir: string) => join(dir, 'node_modules', '.bin', process.platform === 'win32' ? 'remotion.cmd' : 'remotion');

export type EnsureOpts = {
  /** Project to copy in when there is none (default: the platform's templates/scenes). */
  template?: string;
  platform: string;
  threeD?: boolean;
  /** Add the video kit; the value is the GitHub owner scope it is published under (platformPins().vp_scope). */
  kit?: string;
  log?: (line: string) => void;
};

/** Only the video kit (and what it pins) is missing, and there is no token to install it with, as in a studio that runs as
 *  a background service: the project still renders its own scenes. */
export const kitOutOfReach = (missing: string[], env = process.env) =>
  !env.GITHUB_PACKAGES_TOKEN && !env.NODE_AUTH_TOKEN && missing.some((n) => n.startsWith('@studio/'))
  && missing.every((n) => KIT.some((k) => n === `@studio/${k}`) || n in KIT_PEERS || n in THREE_D_DEV || n === '@remotion/fonts' || n === '@remotion/three');

/** Makes the scenes project ready to render. Throws with the step that failed. */
export const ensureScenes = (dir: string, o: EnsureOpts): ScenesState => {
  const log = o.log ?? ((l: string) => console.log(l));
  // npm and Remotion's download write to the terminal: on Windows npm.cmd needs a shell.
  const win = process.platform === 'win32';
  const run = (bin: string, args: string[]) => spawnSync(win ? `"${bin}"` : bin, args, {cwd: dir, stdio: 'inherit', shell: win}).status === 0;
  if (!readPkg(dir)) {
    cpSync(o.template ?? join(o.platform, 'templates', 'scenes'), dir, {recursive: true});
    log(`made the channel's scenes project in ${dir}`);
  }
  if (o.threeD && addThreeD(dir)) log('added the 3D packages (three.js, @react-three/fiber, @remotion/three)');
  if (o.kit) {
    if (!process.env.GITHUB_PACKAGES_TOKEN && !process.env.NODE_AUTH_TOKEN) throw new Error('the video kit installs from GitHub Packages: set GITHUB_PACKAGES_TOKEN (classic token, read:packages) first');
    if (addKit(dir, o.kit)) log(`added the video kit ${KIT_VERSION} (maths, maps, 3D surfaces, physics, style library) and the versions it needs`);
    if (addLibrary(dir)) log('added the style library composition (src/library.tsx, StyleScene)');
  }
  let st = scenesState(dir);
  if (!st.project) throw new Error(`${dir}/package.json has no remotion dependency: not a Remotion project`);
  if (!st.installed && kitOutOfReach(st.missing)) {
    log("the video kit is not installed and there is no GITHUB_PACKAGES_TOKEN here: own scenes render, style library scenes don't (the owner runs vp scenes setup --kit in a terminal)");
  } else if (!st.installed) {
    const nm = join(dir, 'node_modules'), bin = join(nm, '.bin');
    if (existsSync(bin) && lstatSync(bin).isSymbolicLink()) ownBin(nm, realpathSync(bin)); // links made before .bin was its own
    log(`installing the scenes project's packages (${st.missing.length} missing or out of date: ${st.missing.slice(0, 4).join(', ')}${st.missing.length > 4 ? '…' : ''})`);
    if (!run(npm(), ['install', '--no-audit', '--no-fund'])) throw new Error(`npm install failed in ${dir}: run it there by hand to see why`);
    const after = scenesState(dir).missing;
    if (after.length) throw new Error(`npm install left ${after.join(', ')} missing or out of date in ${dir}: run npm install there by hand to see why`);
  }
  // The kit's scenes load its fonts from public/fonts/video-core: copy them in once the kit is installed, and again
  // after an install (a newer kit can bring new fonts).
  if (st.kit && existsSync(join(dir, 'node_modules', '@studio', 'video-core', 'package.json')) && (!st.installed || !existsSync(join(dir, 'public', 'fonts', 'video-core')))) {
    const ok = spawnSync(process.execPath, ['--input-type=module', '-e', "import('@studio/video-core/node').then((m) => m.copyFonts('public'))"], {cwd: dir, stdio: 'inherit'}).status === 0;
    log(ok ? 'copied the kit fonts into public/fonts/video-core' : 'could not copy the kit fonts: run copyFonts from @studio/video-core/node in the scenes project');
  }
  if (!browserReady(dir)) {
    log("downloading Remotion's browser (Chrome Headless Shell, about 460 MB on disk; one time)");
    if (!run(remotionBin(dir), ['browser', 'ensure'])) throw new Error(`remotion browser ensure failed in ${dir}`);
  }
  st = scenesState(dir);
  return st;
};
