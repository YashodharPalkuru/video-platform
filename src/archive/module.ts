/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'archive',
  title: 'Archive',
  where: '`src/archive/`, `vp archive`, Settings › This computer in the studio',
  order: 67,
  summary: 'a finished video\'s renders (what git ignores, and out/<slug>) move to a drive, each file checked before the original goes; music and voice stay and get a copy there; videos/<slug>/archived.json says where; Bring back copies them home',
  commands: [
    {name: 'archive', file: 'archive', usage: ['vp archive [list | <slug> [--to <dir>] [--dry-run] | restore <slug>]   move a finished video\'s renders to a drive, and back']},
  ],
});
