/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'shots',
  title: 'Shot cards',
  where: '`src/shots/`, `templates/shots/<id>.json`, `vp shots`, `card` on a shot in shots.json',
  order: 65,
  docs: 'docs/shots.md',
  summary: 'a library of shot recipes (choreography, length, beat hits, intents, kit pieces, pitfalls) that every style can draw; the shot list picks one card per shot and `vp explainer check` holds the shot to it. See [docs/shots.md](docs/shots.md)',
  commands: [
    {name: 'shots', file: 'shots', usage: ['vp shots [list] [--intent <i>] [--category <c>] [--json] | vp shots show <id>  the shot card library'], ownHelp: true},
  ],
});
