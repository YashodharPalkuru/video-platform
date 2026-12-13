/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';
import {files} from './files-panel';

export default defineModule({
  id: 'studio',
  title: 'Studio app',
  where: '`vp studio`, `vp workspace`, `src/studio/`, `studio-ui/`',
  order: 10,
  docs: 'docs/studio.md',
  summary: 'local review app: walk a video topic → publish pack, review steps and scenes (stills, voice, render, claims), approve or comment; runs vp steps and Claude skills from a run queue; extension panels. Server on macOS or Windows; phones and tablets open it (`--remote` over Tailscale, `--lan` on Wi-Fi) and install it as an app. See [docs/studio.md](docs/studio.md), [docs/devices.md](docs/devices.md)',
  commands: [
    {name: 'studio', file: 'studio', usage: ['vp studio [--workspace dir]    studio app: walk a video topic -> publish, review steps and scenes, comment']},
    {name: 'workspace', file: 'workspace', usage: ['vp workspace init|status [dir] platform + design + channel repos side by side (workspace.yaml)'], ownHelp: true},
  ],
  studio: files,
});
