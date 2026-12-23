/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'engine',
  title: 'Engine',
  where: '`src/engine/`, `cli/`',
  core: true,
  order: 1,
  summary: 'storyboard validation, markers (`{#m}`, `"@m"`), quantities (`$q.*`), plan, credit gates + ledger, voice library',
  commands: [
    {name: 'audition', file: 'audition', usage: ['vp audition --lang te --text "..."   compare library voices (paid, capped)']},
    {name: 'channel', file: 'channel-check', usage: ['vp channel                     check channel.yaml']},
    {name: 'master', file: 'master', usage: ['vp master <out.mp4> [--check]  loudness master: -14 LUFS, -1 dBTP']},
  ],
});
