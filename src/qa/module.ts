/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';
import {qa} from './panel';

export default defineModule({
  id: 'qa',
  title: 'QA',
  where: '`src/qa`, `vp qa`',
  order: 30,
  docs: 'docs/qa.md',
  summary: 'automatic checks on a render before upload: YouTube spec, freshness vs storyboard, black/blank and frozen frames, silence and missing voice, loudness, captions (stale, speed, sync drift vs the voice), text cut off / clipped / outside the safe area (measured in Chrome), long-form and Shorts. Report `out/<slug>/<lang>/qa.json` (studio QA panel). See [docs/qa.md](docs/qa.md)',
  commands: [
    {name: 'qa', file: 'qa', usage: ['vp qa <video> [--draft] [--short]  automatic QA of a render: spec, blank/frozen frames, sound, captions, text'], ownHelp: true},
  ],
  studio: qa,
});
