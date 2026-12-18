/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'beats',
  title: 'Beats',
  where: '`src/beats`, `vp beats`, `cli/beats.py`',
  order: 13,
  docs: 'docs/beats.md',
  summary: 'beat grid of a soundtrack (librosa beats fitted to an even grid: tempo, phase, bar starts), used to snap cuts onto the music. The Python it needs installs itself on first use. See [docs/beats.md](docs/beats.md)',
  commands: [
    {name: 'beats', file: 'beats', usage: ['vp beats <audio> [--out grid.json] | vp beats setup  beat grid of a track (tempo, beats, bar starts)'], ownHelp: true},
  ],
});
