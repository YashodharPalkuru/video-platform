/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'taste',
  title: 'The owner\'s taste',
  where: '`src/taste/`, `vp taste`, `videos/<slug>/choices.json`',
  order: 68,
  summary: 'every pick card is kept with all its options, so what the owner chooses and turns down can be learned from; `vp taste` counts how often the recommended option was taken, against luck',
  commands: [
    {name: 'taste', file: 'taste', usage: ['vp taste [show] [--step story] [--json] | fill | ignore <slug> "<why>"   what the owner picks, step by step (fill: earlier picks from the chats)']},
  ],
});
