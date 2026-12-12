/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'standard',
  title: 'Visual standard',
  where: '`src/standard`, `vp render`',
  order: 25,
  docs: 'docs/standard.md',
  commands: [
    {name: 'variety', file: 'variety', usage: ['vp variety <video> [--json]    variety gate on the storyboard: grounds, layouts, transitions at sections']},
    {name: 'audit', file: 'audit', usage: ['vp audit <video> [--lang en] [--draft]  blind design audit: frames, sheet, one brief per auditor (median of the panel)']},
  ],
  summary: "every render is scored by `cli/motion_bench.py` (pace + framing) against the platform default standard ([docs/standard.md](docs/standard.md), v1.1: pace, framing, narration speed) merged with any `channel.yaml standard` overrides (`vp channel` prints the result); a final render that breaks it fails (`--allow-below-standard` overrides); scores go to `out/<slug>/<lang>/render.json` and the channel's review manifest (`paths.review`). `vp bench` compares render settings; `vp variety` checks grounds, layout repetition and section transitions on the storyboard before anything renders",
});
