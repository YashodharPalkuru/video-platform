/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'scaffold',
  title: 'New channel',
  where: '`vp create-channel`, `templates/channel`',
  order: 70,
  summary: 'asks a few questions (or flags), writes a channel repo pinned to this platform version: channel.yaml, Remotion entry + registry, sample video, playbook/lessons/performance skeletons',
  commands: [
    {name: 'create-channel', file: 'create-channel', usage: ['vp create-channel [folder]     new channel repo from the template (questions or flags)']},
  ],
});
