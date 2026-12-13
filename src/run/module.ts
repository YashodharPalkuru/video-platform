/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'run',
  title: 'Where work runs',
  where: '`src/run`, `cli/run-exec.ts`, `worker/`, `vp where`',
  order: 58,
  docs: 'docs/where-work-runs.md',
  summary: 'channel.yaml `run:` sends each kind of job to this computer (default), a Google Cloud Run job (`worker/`), or your own command; `vp where` shows the plan',
  commands: [
    {name: 'where', file: 'where', usage: ['vp where [--json]   where each step and vp command runs for this channel (channel.yaml run:)']},
  ],
});
