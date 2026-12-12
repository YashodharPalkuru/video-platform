/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'factcheck',
  title: 'Fact check',
  where: '`src/factcheck/`, `vp check`, `vp facts`',
  order: 20,
  summary: 'every number needs a sourced claim in `videos/<slug>/claims.json`; a person sets `verified`; pacing, translations, banned words, Sources card, sign-off gates per stage',
  commands: [
    {name: 'check', file: 'facts', usage: ['vp check <video> [--stage voice]  numbers need sourced claims; pacing; translations'], prepend: ['check']},
    {name: 'facts', file: 'facts', usage: ['vp facts init|sources|description|script|schema <video>']},
  ],
});
