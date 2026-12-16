/**
 * The channel's scenes project: one Remotion project per channel (scenes/, or channel.yaml explainer.scenes) that
 * renders shots written as code (comic panels, 3D) to frames. Setup makes it ready in one go, so the first render in a
 * video never stops to install packages or download Remotion's browser (Chrome Headless Shell, about 460 MB):
 *   1. the project, from templates/scenes (or a format's project) when there is none
 *   2. 3D packages (three.js, @react-three/fiber, @remotion/three) when asked, pinned to the project's Remotion
 *   3. npm install when a package in package.json is not in node_modules
 *   4. `remotion browser ensure`
 * `scenesState` only looks; `ensureScenes` changes the project and runs npm.
 */
import {spawnSync} from 'node:child_process';
import {cpSync, existsSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';

/** Where a channel keeps its scenes project. */
export const scenesDir = (root: string, ch: unknown) => resolve(root, (ch as {explainer?: {scenes?: string}})?.explainer?.scenes ?? 'scenes');

/** Packages a 3D scene needs. @remotion/three takes the project's Remotion version. */
export const THREE_D = {three: '^0.169.0', '@react-three/fiber': '^8.17.10', '@react-three/postprocessing': '^2.19.1', postprocessing: '^6.39.6'} as const;
export const THREE_D_DEV = {'@types/three': '^0.169.0'} as const;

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

export const scenesState = (dir: string): ScenesState => {
  const p = readPkg(dir);
  const all = p ? deps(p) : {};
  const project = !!p && 'remotion' in all;
  const missing = Object.keys(all).filter((n) => !existsSync(join(dir, 'node_modules', n, 'package.json')));
  return {dir, project, installed: project && missing.length === 0, missing, browser: project && browserReady(dir), threeD: '@remotion/three' in all && 'three' in all};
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

const npm = () => (process.platform === 'win32' ? 'npm.cmd' : 'npm');
const remotionBin = (dir: string) => join(dir, 'node_modules', '.bin', process.platform === 'win32' ? 'remotion.cmd' : 'remotion');

export type EnsureOpts = {
  /** Project to copy in when there is none (default: the platform's templates/scenes). */
  template?: string;
  platform: string;
  threeD?: boolean;
  log?: (line: string) => void;
};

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
  let st = scenesState(dir);
  if (!st.project) throw new Error(`${dir}/package.json has no remotion dependency: not a Remotion project`);
  if (!st.installed) {
    log(`installing the scenes project's packages (${st.missing.length} missing; one time, a minute or two)`);
    if (!run(npm(), ['install', '--no-audit', '--no-fund'])) throw new Error(`npm install failed in ${dir}: run it there by hand to see why`);
  }
  if (!browserReady(dir)) {
    log("downloading Remotion's browser (Chrome Headless Shell, about 460 MB on disk; one time)");
    if (!run(remotionBin(dir), ['browser', 'ensure'])) throw new Error(`remotion browser ensure failed in ${dir}`);
  }
  st = scenesState(dir);
  return st;
};
