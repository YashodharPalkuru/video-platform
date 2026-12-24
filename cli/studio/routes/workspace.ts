/** Home: the workspace with its channels and videos, its backup, phones, and stopping a job. */
import {freeSpace} from '../../../src/archive/archive';
import {listVideos, loadChannelAt} from '../../../src/studio/channels';
import {claudeNow} from '../agents';
import {backUpNow, backupView} from '../backup';
import {uiBuild} from '../env';
import {send} from '../http';
import {tools} from '../jobs';
import {notifier} from '../notify';
import {remoteView} from '../remote';
import {videoSummary} from '../video';
import {channels, WS_DIR} from '../workspace';
import type {Request, Route} from './table';

export const workspaceRoutes: Route<Request>[] = [
  {path: 'workspace', handle: async ({req, res, client}) => {
    if (req.method === 'GET') {
      const st = claudeNow();
      const disk = freeSpace(WS_DIR);
      return send(res, 200, {
        dir: WS_DIR, ...(disk ? {disk} : {}), ...backupView(),
        channels: channels().map((c) => {
          try { const ch = loadChannelAt(c.root); return {id: c.id, name: ch.name, handle: ch.handle, videos: listVideos(c.root, ch).map((slug) => { const v = videoSummary(c.id, c.root, ch, slug); return v.need && notifier.unread(c.id, slug, v.need) ? {...v, need: {...v.need, unread: true}} : v; }).sort((a, b) => b.updated - a.updated)}; }
          catch (e) { return {id: c.id, name: c.id, error: (e as Error).message, videos: []}; }
        }),
        claude: st.available ? {available: true, version: st.version, auth: st.signedIn ? st.auth : 'not signed in: see Settings', note: st.note} : {available: false, note: 'Claude Code not found: see Settings'},
        client: {remote: client.remote, who: client.who, os: process.platform}, build: uiBuild(),
      });
    }
    return false;
  }},
  {path: 'backup', handle: async ({req, res}) => {
    if (req.method === 'POST') { backUpNow(); return send(res, 200, {ok: true}); }
    return false;
  }},
  {path: 'remote', handle: async ({req, res, client}) => {
    if (req.method === 'GET') return send(res, 200, remoteView(client.remote));
    return false;
  }},
  {path: 'jobs', handle: async ({req, res, parts}) => {
    if (parts[2] && parts[3] === 'stop' && req.method === 'POST') return send(res, 200, {ok: tools.stop(parts[2])});
    return false;
  }},
];
