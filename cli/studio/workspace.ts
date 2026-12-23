/** The workspace this studio works on: its channels, the platform copy they use, and the local store when it is on. */
import {existsSync, writeFileSync} from 'node:fs';
import {basename, dirname, join} from 'node:path';
import {openLocalStore} from '../../src/store/local';
import {applyAiKeys} from '../../src/studio/aikeys';
import {loadChannelAt} from '../../src/studio/channels';
import {StoreSync} from '../../src/studio/storesync';
import {abs, isChannel, loadWorkspace, Workspace, WORKSPACE_FILE, workspaceYaml} from '../../src/studio/workspace';
import {DIR, PKG} from './env';
import {HttpError} from './http';

const loadWs = (): {dir: string; ws: Workspace; lone: boolean} => {
  const w = loadWorkspace(DIR);
  if (w) return {dir: DIR, ws: w, lone: false};
  // Started on a channel repo whose parent folder is a workspace listing it (New channel makes one): use that workspace.
  const up = isChannel(DIR) ? loadWorkspace(dirname(DIR)) : null;
  if (up && up.channels.some((c) => abs(dirname(DIR), c) === DIR)) return {dir: dirname(DIR), ws: up, lone: false};
  if (isChannel(DIR)) return {dir: dirname(DIR), ws: {version: 1, channels: [basename(DIR)], extensions: []}, lone: true};
  return {dir: DIR, ws: {version: 1, channels: [], extensions: []}, lone: false};
};

const loaded = loadWs();
export const WS_DIR = loaded.dir;
// Plan or API key per AI company (Settings › Accounts and keys): every tool the studio starts inherits the choice.
applyAiKeys(WS_DIR);
export let WS = loaded.ws;
export const PLATFORM = WS.platform ? abs(WS_DIR, WS.platform) : PKG;
// workspace.yaml `store: true`: channels are the store's cache folders, kept in step with the store (src/studio/storesync.ts).
export const SYNC = WS.store ? new StoreSync({stores: openLocalStore(), busy: (ch, slug) => storeBusy(ch, slug)}) : undefined;
/** A job or a Claude answer is still writing this video (set once tools and chat exist). */
let storeBusy: (ch: string, slug: string) => boolean = () => false;
const channelRoot = (c: string) => (SYNC ? SYNC.root(basename(abs(WS_DIR, c))) : abs(WS_DIR, c));

if (SYNC) {
  console.log(`vp studio: channels from the store (${SYNC.cache}, holder ${SYNC.holder})`);
  await SYNC.prepare(WS.channels.map((c) => basename(abs(WS_DIR, c))));
  SYNC.start();
}

export const channels = () => WS.channels.map((c) => ({id: basename(abs(WS_DIR, c)), root: channelRoot(c)})).filter((c) => existsSync(c.root));

export const channelById = (id: string) => {
  const c = channels().find((x) => x.id === id);
  if (!c) throw new HttpError(404, `unknown channel ${id}`);
  return {...c, ch: loadChannelAt(c.root)};
};

/** Jobs a channel panel starts (no video): kept under this name in out/studio/jobs/. */
export const CHANNEL_JOBS = '_channel';
/** Push what is open and give the leases back before the process ends (at most 15 s: launchd waits 20). */
export const closeStore = () => (SYNC ? Promise.race([SYNC.close(), new Promise((r) => setTimeout(r, 15_000))]) : Promise.resolve());

/** jobs.ts says here how to tell that a video is being worked on: this file cannot ask it, it is loaded first. */
export const whenBusy = (f: typeof storeBusy) => { storeBusy = f; };
/** A channel made in the studio joins the workspace, and workspace.yaml. */
export const addChannel = (folder: string) => {
  WS = {...WS, channels: [...WS.channels, folder]};
  // Started on one channel repo: its parent folder becomes a workspace now, so both channels are there after a restart.
  writeFileSync(join(WS_DIR, WORKSPACE_FILE), workspaceYaml(WS));
};
