/**
 * The workspaces this computer's studio knows (~/.config/video-platform/studio.json): the folders added on the start
 * page, and which one the studio opens. A workspace is a folder with workspace.yaml listing its channel repos.
 */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename, dirname, join, resolve} from 'node:path';
import {discover, isChannel, loadWorkspace, WORKSPACE_FILE, workspaceYaml, abs} from './workspace';

export type StudioConfig = {current?: string; workspaces: string[]};
export const configFile = (home = homedir()) => process.env.VP_STUDIO_CONFIG ?? join(home, '.config', 'video-platform', 'studio.json');

export const readConfig = (file = configFile()): StudioConfig => {
  try {
    const c = JSON.parse(readFileSync(file, 'utf8'));
    const ws = Array.isArray(c.workspaces) ? c.workspaces.filter((d: unknown): d is string => typeof d === 'string') : [];
    return {current: typeof c.current === 'string' ? c.current : undefined, workspaces: ws};
  } catch { return {workspaces: []}; }
};
export const writeConfig = (c: StudioConfig, file = configFile()) => {
  mkdirSync(dirname(file), {recursive: true});
  writeFileSync(file, `${JSON.stringify({current: c.current, workspaces: [...new Set(c.workspaces)]}, null, 2)}\n`);
};

/** `~/x` and relative paths, from the start page's text box. */
export const expandDir = (d: string, home = homedir()) => resolve(d.trim().replace(/^~(?=$|\/)/, home));

/** Adds a folder (made if missing) as a workspace and opens it next. A folder without workspace.yaml gets one,
    listing the channel repos already in it. A channel repo itself is fine too (the studio opens its parent). */
export const addWorkspace = (dirIn: string, file = configFile()) => {
  const dir = expandDir(dirIn);
  if (!existsSync(dir)) mkdirSync(dir, {recursive: true});
  if (!loadWorkspace(dir) && !isChannel(dir)) writeFileSync(join(dir, WORKSPACE_FILE), workspaceYaml({...discover(dir), extensions: []}));
  const c = readConfig(file);
  writeConfig({current: dir, workspaces: [...c.workspaces.filter((w) => w !== dir), dir]}, file);
  return dir;
};

/** Adds a channel repo now in the workspace to its workspace.yaml. */
export const registerChannel = (ws: string, channelDir: string) => {
  const w = loadWorkspace(ws) ?? {...discover(ws), extensions: []};
  const rel = basename(channelDir);
  if (!w.channels.some((c) => abs(ws, c) === resolve(channelDir))) w.channels = [...w.channels, rel];
  writeFileSync(join(ws, WORKSPACE_FILE), workspaceYaml(w));
};

export type WorkspaceSummary = {dir: string; name: string; exists: boolean; channels: {id: string; name: string}[]};
const channelName = (dir: string) => {
  try { return readFileSync(join(dir, 'channel.yaml'), 'utf8').match(/^name:\s*"?([^"\n]+)"?/m)?.[1]?.trim() ?? basename(dir); } catch { return basename(dir); }
};
export const summarize = (dir: string): WorkspaceSummary => {
  if (!existsSync(dir)) return {dir, name: basename(dir), exists: false, channels: []};
  if (isChannel(dir) && !loadWorkspace(dir)) return {dir, name: basename(dir), exists: true, channels: [{id: basename(dir), name: channelName(dir)}]};
  const w = loadWorkspace(dir);
  return {dir, name: basename(dir), exists: true, channels: (w?.channels ?? []).map((c) => ({id: basename(c), name: channelName(abs(dir, c))}))};
};
