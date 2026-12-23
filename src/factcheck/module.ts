/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'factcheck',
  title: 'Fact check',
  where: '`src/factcheck/`, the check before an upload',
  order: 20,
  summary: 'every number needs a sourced claim in `videos/<slug>/claims.json`; a person sets `verified`; pacing, translations, banned words, Sources card, sign-off gates per stage',
});
