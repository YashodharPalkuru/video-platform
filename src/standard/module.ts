/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'standard',
  title: 'Visual standard',
  where: '`src/standard`, `vp watch`, `vp film`',
  order: 25,
  docs: 'docs/standard.md',
  commands: [
    {name: 'watch', file: 'watch', usage: ['vp watch <video> --scenes a,b [--lang en] [--draft] [--panel 3]  watched motion review: timestamped sheets + narration + one brief per reviewer', 'vp watch --clip f.mp4 (--srt f.srt [--from s --to s] | --words manifest.json --scene id) [--out dir]', 'vp watch --score <dir>         panel result from verdict-*.json (median; exit 1 below standard.watch)']},
    {name: 'film', file: 'film', usage: ['vp film <video> [--lang en] [--draft] [--json]  film measures vs the channel reference video: new pictures a minute, calm between changes, dead air, bed under the voice', 'vp film --clip f.mp4 [--from s --to s]']},
  ],
  summary: 'the default pace and framing limits ([docs/standard.md](docs/standard.md)) merged with `channel.yaml standard` overrides (`vp channel` prints the result). `cli/motion_bench.py` measures a finished video against them for `vp qa`; `vp film` compares it with the channel\'s reference video; `vp watch` prepares a watched review',
});
