/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'styles',
  title: 'Styles and formats',
  where: '`src/styles/`, `templates/styles/<id>/`, `templates/formats/<id>/`, `vp explainer style|format`, `vp styles`, `style.json` + `format.json` in the video',
  order: 64,
  summary: 'every video is a STYLE (how it looks, moves and sounds: camera grammar per shot intent, native transitions, motion feel, sound palette, pitfalls, variation space) times a FORMAT (what it does: sections, pace, shot intents, camera budget, reading-time rules); shared shot intents and camera moves let one shot list render in any style; a suggester ranks styles for a topic and proposes guest scenes',
  commands: [{name: 'styles', file: 'styles', usage: ['vp styles [list] | suggest "<topic>"   the style library by shelf; which style fits a topic (docs/styles.md)'], ownHelp: true}],
});
