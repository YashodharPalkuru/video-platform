/** What a channel page asks for: files, jobs, panels, series, voices. */
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {previewFile, VOICE_ID} from '../../../src/engine/voice-library';
import {createSeries, episodesOf, listSeries, nextEpisode} from '../../../src/series/series';
import {safePath} from '../../../src/studio/channels';
import {forget, receive} from '../../../src/studio/uploads';
import {HttpError, readBody, send, serveFile} from '../http';
import {tools} from '../jobs';
import {uploadsDir} from '../message';
import {panelAction, panelCtx, panelsFor, panelView} from '../panels';
import {CHANNEL_JOBS, PLATFORM} from '../workspace';
import type {ChannelRequest, Route} from './table';

export const channelRoutes: Route<ChannelRequest>[] = [
  {path: 'file', handle: async ({req, res, url, root}) => {
    if (req.method === 'GET') {
      const file = safePath(root, url.searchParams.get('path') ?? '');
      if (!file) throw new HttpError(403, 'path outside the channel or hidden');
      return serveFile(req, res, file);
    }
    return false;
  }},
  {path: 'uploads', handle: async ({req, res, url, parts, root, ch}) => {
    // A file for the next message (raw body; ?name=song.mp4): it waits here until the message is sent.
    if (!parts[4] && req.method === 'PUT') {
      const n = Number(req.headers['content-length']);
      try { return send(res, 200, await receive(uploadsDir(root, ch), url.searchParams.get('name') ?? '', req, Number.isFinite(n) && n > 0 ? n : undefined)); }
      catch (e) { const code = (e as {code?: unknown}).code; throw new HttpError(typeof code === 'number' ? code : 500, (e as Error).message); }
    }
    if (parts[4] && req.method === 'DELETE') { forget(uploadsDir(root, ch), parts[4]); return send(res, 200, {ok: true}); }
    return false;
  }},
  {path: 'jobs', handle: async ({req, res, parts, channel, root, ch}) => {
    if (parts[4] && parts[5] === 'retry' && req.method === 'POST') {
      try { return send(res, 200, {ok: true, job: tools.retry({channel, root, ch, id: parts[4]})}); } catch (e) { throw new HttpError(409, (e as Error).message); }
    }
    return false;
  }},
  {path: 'panels', handle: async ({req, res, parts, channel, root, ch}) => {
    if (!parts[4] && req.method === 'GET') return send(res, 200, {panels: panelsFor(panelCtx({channel, root, ch}), 'channel'), jobs: tools.list(root, ch, CHANNEL_JOBS)});
    if (parts[4] && parts[5] && req.method === 'GET') return send(res, 200, await panelView(panelCtx({channel, root, ch}), parts[4], parts[5]));
    return false;
  }},
  {path: 'panel-action', handle: async ({req, res, channel, root, ch}) => {
    if (req.method === 'POST') {
      const a = await panelAction(panelCtx({channel, root, ch}), await readBody(req));
      try { return send(res, 200, {ok: true, job: tools.start({channel, root, ch, slug: CHANNEL_JOBS, ...a})}); } catch (e) { throw new HttpError(409, (e as Error).message); }
    }
    return false;
  }},
  {path: 'series', handle: async ({req, res, parts, root, ch}) => {
    // Series in the channel (series/<id>/), for the new-video form and the start page.
    if (!parts[4] && req.method === 'GET') {
      const vids = join(root, ch.paths.videos);
      return send(res, 200, {series: listSeries(root).map((x) => ({id: x.id, title: x.title, code: x.code, episodes: episodesOf(vids, x.id).length, next: nextEpisode(vids, x.id), playlist: Object.keys(x.playlists).length > 0}))});
    }
    if (!parts[4] && req.method === 'POST') {
      const b = await readBody(req);
      const t = String(b.title ?? '').trim();
      if (!t) throw new HttpError(400, 'title: the series name');
      try { const x = createSeries(root, {title: t.slice(0, 100), ...(typeof b.about === 'string' ? {about: b.about.slice(0, 1000)} : {})}); return send(res, 200, {id: x.id, title: x.title, code: x.code, episodes: 0, next: 1, playlist: false}); }
      catch (e) { throw new HttpError(400, (e as Error).message); }
    }
    return false;
  }},
  {path: 'voice', handle: async ({req, res, parts, root}) => {
    // A voice's own free sample, downloaded once (vp voices preview keeps it on this computer).
    if (parts[4] && req.method === 'GET') {
      const id = parts[4];
      if (!VOICE_ID.test(id)) throw new HttpError(400, 'bad voice id');
      const file = previewFile(id);
      if (!existsSync(file)) await new Promise<void>((ok) => { spawn(process.execPath, [join(PLATFORM, 'cli', 'vp.mjs'), '--channel', root, 'voices', 'preview', id], {cwd: root, stdio: 'ignore', timeout: 30_000}).on('close', () => ok()).on('error', () => ok()); });
      return serveFile(req, res, file);
    }
    return false;
  }},
];
