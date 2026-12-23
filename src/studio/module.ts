/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'studio',
  title: 'Studio app',
  where: '`vp studio`, `vp workspace`, `src/studio/`, `studio-ui/`',
  order: 10,
  docs: 'docs/studio.md',
  summary: 'chat-first studio: each video is one Claude Code session that does the work with the vp tools (skill video-explainer) and stops for the owner\'s pick at taste steps (story, shots, voice, look, review, publish, Shorts); paid voice and uploads run only on the owner\'s click; Settings (channel instructions, model per role, keys) and Analytics (views and cost per video). Server on macOS or Windows; phones and tablets open it (`--remote` over Tailscale, `--lan` on Wi-Fi) and install it as an app. See [docs/studio.md](docs/studio.md), [docs/devices.md](docs/devices.md)',
  commands: [
    {name: 'studio', file: 'studio', usage: ['vp studio [--workspace dir]    studio app: make a video by chatting with Claude, pick at taste steps, publish', 'vp studio service install|status|start|stop|uninstall   run it at login; its address shows Start studio while it is stopped', 'vp studio test [--engines claude,codex,agy]   does everything still work? one short video per agent on a copy of this channel; free, nothing published']},
    {name: 'voices', file: 'voices', usage: ['vp voices list | find "<what the script needs>" | preview <id>   narrator voices and their free samples']},
    {name: 'style', file: 'style', usage: ['vp style add <youtube-url|file> | youtube | list   example videos and your YouTube channel → style guides Claude reads (style/)']},
    {name: 'dictation', file: 'dictation', usage: ['vp dictation setup|status|test  the studio mic: speech-to-text on this computer (whisper.cpp), not the browser\'s']},
    {name: 'workspace', file: 'workspace', usage: ['vp workspace init|status [dir] platform + design + channel repos side by side (workspace.yaml)'], ownHelp: true},
  ],
});
