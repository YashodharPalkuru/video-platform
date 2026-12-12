/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';
import {shorts} from './panel';

export default defineModule({
  id: 'shorts',
  title: 'Shorts',
  where: '`src/shorts`, `vp shorts`',
  order: 35,
  docs: 'docs/shorts.md',
  summary: "picks 3-5 self-contained runs of scenes from a long video (hook first line, full-sentence ending, fits the limit in every language; reasons shown), rebuilds them as 1080x1920 storyboards with burned-in captions, a hook on frame 0 and an optional end card, reuses the long video's voice, writes `videos/<slug>/shorts/shorts.json` for review ([docs/shorts.md](docs/shorts.md))",
  commands: [
    {name: 'shorts', file: 'shorts', usage: ['vp shorts <video> [--dry] [--stills] [--render]  vertical Shorts cut from a long video (docs/shorts.md)'], ownHelp: true},
  ],
  studio: shorts,
});
