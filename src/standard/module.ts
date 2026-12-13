/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'standard',
  title: 'Visual standard',
  where: '`src/standard`, `vp render`',
  order: 25,
  docs: 'docs/standard.md',
  commands: [
    {name: 'pace', file: 'pace', usage: ['vp pace <video> [--lang en] [--all] [--json]  pace check on the storyboard: longest stretch without a new visual beat, per scene']},
    {name: 'variety', file: 'variety', usage: ['vp variety <video> [--json]    variety gate on the storyboard: grounds, layouts, transitions at sections']},
    {name: 'library', file: 'library', usage: ['vp library <video> [--json]    library usage: grounds, layouts, media used vs available (report)', 'vp library --catalogue          every ground, layout and media component with when to use it']},
    {name: 'watch', file: 'watch', usage: ['vp watch <video> --scenes a,b [--lang en] [--draft] [--panel 3]  watched motion review: timestamped sheets + narration + one brief per reviewer', 'vp watch --clip f.mp4 (--srt f.srt [--from s --to s] | --words manifest.json --scene id) [--out dir]', 'vp watch --score <dir>         panel result from verdict-*.json (median; exit 1 below standard.watch)']},
    {name: 'film', file: 'film', usage: ['vp film <video> [--lang en] [--draft] [--json]  film measures vs the channel reference video: new pictures a minute, calm between changes, dead air, bed under the voice', 'vp film --clip f.mp4 [--from s --to s]']},
    {name: 'watch-gate', file: 'watch-gate', usage: ['vp watch-gate <video> [--lang en] [--panel 3] [--dry]  the studio\'s Watch gate: quick render, one clip per section, a blind reviewer panel each -> out/<slug>/<lang>/watch.json']},
    {name: 'audit', file: 'audit', usage: ['vp audit <video> [--lang en] [--draft]  blind design audit: frames, sheet, one brief per auditor (median of the panel)']},
  ],
  summary: "every render is scored by `cli/motion_bench.py` (pace + framing) against the platform default standard ([docs/standard.md](docs/standard.md), v1.1: pace, framing, narration speed) merged with any `channel.yaml standard` overrides (`vp channel` prints the result); a final render that breaks it fails (`--allow-below-standard` overrides); scores go to `out/<slug>/<lang>/render.json` and the channel's review manifest (`paths.review`). `vp bench` compares render settings; `vp variety` checks grounds, layout repetition, section transitions and real-media share on the storyboard before anything renders (also an Autopilot Visuals gate, with `vp media check`); `vp library` reports which grounds, layouts and media a video uses out of what is available",
});
