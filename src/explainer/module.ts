/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'explainer',
  title: 'Explainer tools',
  where: '`src/explainer/`, `vp explainer`, `cli/explainer/build.py`',
  order: 12,
  docs: 'docs/explainer.md',
  summary: 'the tools under the studio chat for image-led explainers: voice with word timings (ElevenLabs, paid only with --confirm), one image per shot on the owner\'s ChatGPT plan (Codex), the render engine (zoom, real-to-blueprint reveals, particle flows, labels, captions, ducked music; draft in seconds), a 16-frame contact sheet for self-checks, vertical Shorts with burned-in captions. Shot list format: `src/explainer/shots.ts`. See [docs/explainer.md](docs/explainer.md)',
  commands: [
    {name: 'explainer', file: 'explainer', usage: ['vp explainer status|check|sample|voice|image|images|sheet|build|shorts|setup <slug>  image-led explainer tools (docs/explainer.md)'], ownHelp: true},
    {name: 'harness-step', file: 'harness-step', usage: ['vp harness-step topic|facts|story|shots|look|scenes|review|publish|shorts <slug>  one step through the harness on the video\'s lead (explainer.harness); the owner picks after']},
    {name: 'harness', file: 'harness', usage: ['vp harness runs|trace|approvals|approve|deny|jobs|memory|bench|scoreboard|help  the agent harness (packages/harness) for this channel'], ownHelp: true},
    {name: 'helper', file: 'helper', usage: ['vp helper research|story|critic <slug> "<ask>" [--out <file>]  the lead\'s helper on the agent Setup names for that job; prints its answer'], ownHelp: true},
  ],
});
