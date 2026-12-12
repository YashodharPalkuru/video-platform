/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';
import {assets} from './panel';

export default defineModule({
  id: 'assets',
  title: 'Assets',
  where: '`src/assets/`, `vp asset`',
  order: 40,
  docs: 'docs/assets.md',
  summary: 'line-art icons and wordless diagrams in the channel style: Claude (skill video-assets) or a person writes SVG; `vp asset check` validates (viewBox, live area, one stroke, no fills but dots, one accent, no text) and `save` normalises to the kit part format, writes `assets/<kind>s/<name>.svg` + metadata (description, licence, hash) and `assets/index.json` for video-core `registerIcons()`; `missing` finds icon names a storyboard uses that nothing provides; `sheet` draws a light/dark contact sheet. No image APIs. See [docs/assets.md](docs/assets.md)',
  commands: [
    {name: 'asset', file: 'asset', usage: ['vp asset brief|new|check|save|list|missing|sheet   line-art icons and diagrams in the channel style'], ownHelp: true},
  ],
  studio: assets,
});
