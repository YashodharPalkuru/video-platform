/**
 * The workspaces this computer's studio knows (~/.config/video-platform/studio.json): the folders added on the start
 * page, and which one the studio opens. A workspace is a folder with workspace.yaml listing its channel repos.
 */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename, dirname, join, resolve} from 'node:path';
import {discover, isChannel, loadWorkspace, WORKSPACE_FILE, workspaceYaml, abs} from './workspace';

/** keepAwake: this computer does not sleep while on power (the studio stays reachable from phones). Default on. */
/** archive: where finished videos' renders go (a drive), and whether a published video goes there by itself. */
export type ArchiveConfig = {dir: string; auto?: boolean};
/** allowUsers: other Tailscale logins that may open the studio in --remote mode (this computer's owner always may). */
export type StudioConfig = {current?: string; workspaces: string[]; keepAwake?: boolean; archive?: ArchiveConfig; allowUsers?: string[];
  /** What turns the owner's talking into text: an id from src/studio/dictation-engines.ts. Unset = Whisper on this computer. */
  dictation?: string};
export const configFile = (home = homedir()) => process.env.VP_STUDIO_CONFIG ?? join(home, '.config', 'video-platform', 'studio.json');

export const readConfig = (file = configFile()): StudioConfig => {
  try {
    const c = JSON.parse(readFileSync(file, 'utf8'));
    const ws = Array.isArray(c.workspaces) ? c.workspaces.filter((d: unknown): d is string => typeof d === 'string') : [];
    return {current: typeof c.current === 'string' ? c.current : undefined, workspaces: ws, ...(typeof c.keepAwake === 'boolean' ? {keepAwake: c.keepAwake} : {}),
      ...(c.archive && typeof c.archive.dir === 'string' ? {archive: {dir: c.archive.dir, auto: !!c.archive.auto}} : {}),
      ...(Array.isArray(c.allowUsers) ? {allowUsers: c.allowUsers.filter((u: unknown): u is string => typeof u === 'string' && u.includes('@'))} : {}), ...(typeof c.dictation === 'string' ? {dictation: c.dictation} : {})};
  } catch { return {workspaces: []}; }
};
export const writeConfig = (c: StudioConfig, file = configFile()) => {
  mkdirSync(dirname(file), {recursive: true});
  writeFileSync(file, `${JSON.stringify({current: c.current, workspaces: [...new Set(c.workspaces)], ...(c.keepAwake !== undefined ? {keepAwake: c.keepAwake} : {}), ...(c.archive ? {archive: c.archive} : {}), ...(c.allowUsers?.length ? {allowUsers: c.allowUsers} : {}), ...(c.dictation ? {dictation: c.dictation} : {})}, null, 2)}\n`);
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
  writeConfig({...c, current: dir, workspaces: [...c.workspaces.filter((w) => w !== dir), dir]}, file);
  return dir;
};

/** Takes a folder off the list (its files stay). The open one moves to the newest remaining. */
export const removeWorkspace = (dir: string, file = configFile()) => {
  const c = readConfig(file);
  const rest = c.workspaces.filter((w) => w !== dir);
  writeConfig({...c, workspaces: rest, current: c.current === dir ? rest[rest.length - 1] : c.current}, file);
  return c.current === dir;
};
export const setKeepAwake = (on: boolean, file = configFile()) => writeConfig({...readConfig(file), keepAwake: on}, file);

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
export const setDictation = (id: string | undefined, file = configFile()) => writeConfig({...readConfig(file), dictation: id}, file);
export const setArchive = (a: ArchiveConfig | undefined, file = configFile()) => { const c = readConfig(file); writeConfig({...c, archive: a}, file); };
