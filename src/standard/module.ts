/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'standard',
  title: 'Visual standard',
  where: '`src/standard`, `vp render`',
  order: 25,
  docs: 'docs/standard.md',
  summary: "every render is scored by `cli/motion_bench.py` (pace + framing) against the platform default standard ([docs/standard.md](docs/standard.md), v1.0) merged with any `channel.yaml standard` overrides (`vp channel` prints the result); a final render that breaks it fails (`--allow-below-standard` overrides); scores go to `out/<slug>/<lang>/render.json` and the channel's review manifest (`paths.review`). `vp bench` compares render settings",
});
