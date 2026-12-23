/** The studio's larger areas, each in its own file in cli/ and given only what it needs. */
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {channelAnalytics} from '../../src/studio/analytics';
import {listVideos} from '../../src/studio/channels';
import {claudeOnce} from '../../src/studio/onboard';
import {benchRoutes} from '../studio-bench';
import {ideasRoutes} from '../studio-ideas';
import {inboxRoutes} from '../studio-inbox';
import {youtubeRoutes} from '../studio-youtube';
import {claudeRun} from './agents';
import {HttpError, readBody, send} from './http';
import {tools} from './jobs';
import {CHANNEL_JOBS, PLATFORM} from './workspace';

/** The quality check: a fixed set of videos, scored. */
export const bench = benchRoutes({HttpError, send, readBody, vp: join(PLATFORM, 'cli', 'vp.mjs'), startJob: (o) => tools.start(o), channelJobs: CHANNEL_JOBS});
/** What waits for the owner: requests and lessons. */
export const inbox = inboxRoutes({HttpError, send, readBody, vp: join(PLATFORM, 'cli', 'vp.mjs'), startJob: (o) => tools.start(o), channelJobs: CHANNEL_JOBS, isVideo: (c, slug) => existsSync(join(c.root, c.ch.paths.videos, slug))});
/** Video ideas for Home. */
export const ideas = ideasRoutes({HttpError, send, readBody, claudeRun: (root) => claudeRun(root)});
/** YouTube after the upload: the video's YouTube tab, Releases, All uploads, Playlists, Channel, Comments, Reach. */
export const yt = youtubeRoutes({HttpError, send, readBody, claude: (root, prompt) => claudeOnce({...claudeRun(root), step: 'YouTube text'}, prompt, root), startJob: (o) => tools.start(o),
  jobs: (root, ch, slug) => tools.list(root, ch, slug),
  history: (root, ch) => channelAnalytics(root, ch, listVideos(root, ch).map((slug) => ({slug, title: slug, published: existsSync(join(root, ch.paths.videos, slug, 'publish', 'youtube.json'))})))});
