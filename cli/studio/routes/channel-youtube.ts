/** A channel's YouTube sign-in and its numbers. */
import {chmodSync, existsSync, mkdirSync, statSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {channelAnalytics} from '../../../src/studio/analytics';
import {listVideos, videoTitle} from '../../../src/studio/channels';
import {clientFile, loadClient} from '../../../src/youtube/auth';
import {at, files} from '../files';
import {HttpError, readBody, send} from '../http';
import {checkYoutubeAccount, finishYoutubeLogin, signOutYoutube, startYoutubeLogin} from '../youtube-login';
import type {ChannelRequest, Route} from './table';

export const channelYoutubeRoutes: Route<ChannelRequest>[] = [
  {path: 'youtube-login', handle: async ({req, res, channel, ch}) => {
    // YouTube sign-in: Google's page opens in the browser of the studio computer (loopback redirect), so it starts from there.
    if (req.method === 'POST') {
      try { loadClient(); } catch { throw new HttpError(409, `no Google OAuth client yet: upload it in Settings, or save it as ${clientFile()}`); }
      return send(res, 200, {url: startYoutubeLogin(channel, (await readBody(req)).change === true)});
    }
    if (req.method === 'DELETE') { signOutYoutube(ch); return send(res, 200, {ok: true}); }
    return false;
  }},
  {path: 'youtube-finish', handle: async ({req, res}) => {
    if (req.method === 'POST') return send(res, 200, await finishYoutubeLogin(String((await readBody(req)).url ?? '')));
    return false;
  }},
  {path: 'youtube-account', handle: async ({req, res, ch}) => {
    if (req.method === 'GET') return send(res, 200, await checkYoutubeAccount(ch));
    return false;
  }},
  {path: 'youtube-client', handle: async ({req, res}) => {
    // The Google OAuth client (Desktop app JSON from the Cloud console), uploaded from Settings on any device.
    if (req.method === 'PUT') {
      const raw = String((await readBody(req)).json ?? '');
      if (raw.length > 20_000) throw new HttpError(413, 'that file is too big for an OAuth client');
      let j: {installed?: {client_id?: string; client_secret?: string}; web?: unknown};
      try { j = JSON.parse(raw); } catch { throw new HttpError(400, 'not a JSON file'); }
      if (j.web && !j.installed) throw new HttpError(400, 'this is a Web application client: create a Desktop app client instead');
      if (!j.installed?.client_id || !/\.apps\.googleusercontent\.com$/.test(j.installed.client_id)) throw new HttpError(400, 'not a Google Desktop app OAuth client (client_secret_….json from Google Cloud > Clients)');
      mkdirSync(dirname(clientFile()), {recursive: true});
      writeFileSync(clientFile(), JSON.stringify(j, null, 2) + '\n', {mode: 0o600});
      chmodSync(clientFile(), 0o600);
      return send(res, 200, {ok: true});
    }
    return false;
  }},
  {path: 'analytics', handle: async ({req, res, url, root, ch}) => {
    if (req.method === 'GET') {
      // newest first, so the breakdown opens on the video you worked on last
      const vids = listVideos(root, ch).map((slug) => { const f = files(root, ch, slug); return {slug, title: videoTitle(at(root, f.dir), slug), published: existsSync(at(root, f.record)), t: statSync(at(root, f.dir)).mtimeMs}; })
        .sort((x, y) => y.t - x.t).map(({t: _t, ...v}) => v);
      const focus = url.searchParams.get('video') ?? undefined;
      if (focus && !vids.some((v) => v.slug === focus)) throw new HttpError(404, `no video ${focus}`);
      return send(res, 200, channelAnalytics(root, ch, vids, focus));
    }
    return false;
  }},
];
