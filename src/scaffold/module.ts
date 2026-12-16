/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'scaffold',
  title: 'New channel',
  where: '`vp create-channel`, `vp scenes`, `templates/channel`, `templates/scenes`',
  order: 70,
  summary: 'asks a few questions (or flags), writes a channel repo pinned to this platform version: channel.yaml, Remotion entry + registry, sample video, playbook/lessons/performance skeletons; `vp scenes setup` makes the channel\'s scenes project ready (packages, optional 3D, Remotion\'s browser)',
  commands: [
    {name: 'create-channel', file: 'create-channel', usage: ['vp create-channel [folder]     new channel repo from the template (questions or flags)']},
    {name: 'scenes', file: 'scenes', usage: ['vp scenes [status] | vp scenes setup [--3d]   the channel\'s Remotion scenes project: packages, 3D, Remotion\'s browser']},
  ],
});
