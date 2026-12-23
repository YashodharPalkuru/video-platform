/**
 * The routes of the studio's larger areas (cli/studio-*.ts): YouTube after the upload, the quality check, what waits for
 * the owner, and video ideas.
 */
import {bench, ideas, inbox, yt} from '../plugins';
import type {ChannelRequest, Route, VideoRequest} from './table';

export const pluginChannelRoutes: Route<ChannelRequest>[] = [
  {path: 'bench', handle: ({req, res, parts, channel, root, ch}) => bench.handle(req, res, parts, {channel, root, ch})},
  {path: 'inbox', handle: ({req, res, parts, channel, root, ch}) => inbox(req, res, parts, {channel, root, ch})},
  {path: 'ideas', handle: ({req, res, parts, root, ch}) => ideas.handle(req, res, parts, root, ch)},
  {path: 'youtube', handle: async ({req, res, url, parts, root, ch}) => !!parts[4] && yt.channel(req, res, url, parts, root, ch)},
];
export const pluginVideoRoutes: Route<VideoRequest>[] = [
  {path: 'youtube', handle: ({req, res, parts, root, ch, channel, slug}) => yt.video(req, res, parts, root, ch, channel, slug)},
];
