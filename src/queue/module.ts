/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';
import {queue} from './panel';

export default defineModule({
  id: 'queue',
  title: 'Batch queue',
  where: '`src/queue`, `vp queue`, `vp make --all`',
  order: 50,
  docs: 'docs/queue-and-costs.md',
  summary: 'many videos × languages × steps in one run; resumable (status file per job), limits per kind of work, time estimates learned from history, paid jobs held until `--confirm`. See [docs/queue-and-costs.md](docs/queue-and-costs.md)',
  commands: [
    {name: 'queue', file: 'queue', usage: ['vp queue add|run|status|list|stop|rm   batch: many videos x languages, resumable (cli/queue.ts)'], ownHelp: true},
  ],
  studio: queue,
});
