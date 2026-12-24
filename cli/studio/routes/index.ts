/** Every request the studio answers: the app's own files, Google's sign-in, and the /api/ routes from the tables below. */
import {existsSync, statSync} from 'node:fs';
import {IncomingMessage, ServerResponse} from 'node:http';
import {join, resolve} from 'node:path';
import {isInside} from '../../../src/host/os';
import {UI} from '../env';
import {HttpError, send, serveFile, SLUG} from '../http';
import {channelById} from '../workspace';
import {finishYoutubeLogin} from '../youtube-login';
import {channelRoutes} from './channel';
import {channelSettingsRoutes} from './channel-settings';
import {channelYoutubeRoutes} from './channel-youtube';
import {createChannel, newChannelRoutes} from './new-channel';
import {createVideo, newVideoRoutes} from './new-video';
import {notifyRoutes} from './notify';
import {pluginChannelRoutes, pluginVideoRoutes} from './plugins';
import {setupRoutes} from './setup';
import {stylesRoutes} from './styles';
import {type ChannelRequest, type Request, type Route, table, type VideoRequest} from './table';
import {templatesRoutes} from './templates';
import {videoRoutes} from './video';
import {videoActionsRoutes} from './video-actions';
import {videoChatRoutes} from './video-chat';
import {videoShotsRoutes} from './video-shots';
import {workspaceRoutes} from './workspace';

const videoTable = table<VideoRequest>([...videoRoutes, ...videoShotsRoutes, ...videoChatRoutes, ...videoActionsRoutes, ...pluginVideoRoutes]);

/** The new-video form (no slug yet), or everything about one video. */
const videos: Route<ChannelRequest> = {path: 'videos', handle: async (r) => {
  const {channel, root, ch, parts} = r;
  const slug = parts[4];
  if (!slug) return createVideo(r);
  if (!SLUG.test(slug)) throw new HttpError(400, 'bad video name');
  if (!existsSync(join(root, ch.paths.videos, slug))) throw new HttpError(404, `no video ${slug}`);
  return videoTable(parts[5], {...r, slug, c: {channel, root, ch, slug}});
}};
const channelTable = table<ChannelRequest>([...channelSettingsRoutes, ...channelRoutes, ...channelYoutubeRoutes, ...newVideoRoutes, ...pluginChannelRoutes, videos]);

/** The new-channel form, or everything about one channel. */
const channels: Route<Request> = {path: 'channels', handle: async (r) => {
  const channel = r.parts[2];
  if (!channel) return createChannel(r);
  const {root, ch} = channelById(channel);
  return channelTable(r.parts[3], {...r, channel, root, ch});
}};
const apiTable = table<Request>([...workspaceRoutes, ...templatesRoutes, ...stylesRoutes, ...setupRoutes, ...newChannelRoutes, ...notifyRoutes, channels]);

// Google's sign-in comes back here on the studio computer; on a phone the same address is pasted into Settings instead.
const youtubeCallback = async ({res, url}: Request) => {
  const page = (ok: boolean, msg: string) => send(res, ok ? 200 : 400, `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>YouTube sign-in</title><p style="font:16px system-ui;padding:24px">${msg.replace(/</g, '&lt;')}</p>${ok ? '<p style="font:16px system-ui;padding:0 24px"><a href="/#/_setup">Back to the studio</a></p>' : ''}`, 'text/html; charset=utf-8');
  try { const r = await finishYoutubeLogin(url.toString()); return page(true, `Signed in to the YouTube channel ${r.title}${r.handle ? ` (${r.handle})` : ''}. You can close this tab.`); }
  catch (e) { return page(false, `Sign-in failed: ${(e as Error).message}`); }
};

/** The built app: its files, and its page for every other address. */
const app = (req: IncomingMessage, res: ServerResponse, p: string) => {
  if (!UI) return send(res, 200, `<!doctype html><meta charset=utf-8><title>vp studio</title><p>The studio UI is not built. In the video-platform repo: <code>npm run studio:build</code>.</p>`, 'text/html; charset=utf-8');
  const file = resolve(UI, '.' + (p === '/' ? '/index.html' : p));
  if (isInside(UI, file) && existsSync(file) && statSync(file).isFile()) return serveFile(req, res, file);
  return serveFile(req, res, join(UI, 'index.html'));
};

export const route = async (req: IncomingMessage, res: ServerResponse, client: Request['client']) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const p = url.pathname;
  const parts = p.split('/').filter(Boolean).map(decodeURIComponent);
  // Writes need our header: a page on another site can't set it without a CORS preflight, which we never answer.
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-vp-studio'] !== '1') throw new HttpError(403, 'missing x-vp-studio header');
  const r: Request = {req, res, url, parts, client};
  if (p === '/youtube/callback' && req.method === 'GET') return youtubeCallback(r);
  if (parts[0] !== 'api') return app(req, res, p);
  if (!await apiTable(parts[1], r)) throw new HttpError(404, 'not found');
};
