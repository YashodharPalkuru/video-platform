/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';
import {youtube} from './panel';

export default defineModule({
  id: 'youtube',
  title: 'YouTube',
  where: '`src/youtube/`, `vp publish`, `vp analytics`, `vp youtube`',
  order: 60,
  docs: 'docs/youtube.md',
  summary: 'upload a finished video **as private** with thumbnail, captions, playlist (dry run by default; resumable; `youtube.json` record), pull Analytics into `performance/`. After the upload the studio manages it all: details, release schedule, captions, translations, playlists, channel page, comments, reach (cli/studio-youtube.ts, src/youtube/manage.ts). Your own OAuth client, tokens outside the repo. [docs/youtube.md](docs/youtube.md)',
  commands: [
    {name: 'publish', file: 'publish', usage: ['vp publish <slug> [--upload]   YouTube upload pack: dry run by default; uploads private (docs/youtube.md)'], ownHelp: true},
    {name: 'analytics', file: 'analytics', usage: ['vp analytics <slug>|--all      YouTube numbers -> videos/<slug>/performance/, performance/history.csv'], ownHelp: true},
    {name: 'youtube', file: 'youtube', usage: ['vp youtube login|status|logout sign in with your own Google OAuth client', 'vp youtube dub <slug> --lang hi  a language render\'s sound as WAV for YouTube Studio\'s audio tracks']},
  ],
  studio: youtube,
});
