/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'media',
  title: 'Media',
  where: '`src/media/`, `vp media`',
  order: 42,
  docs: 'docs/media.md',
  summary: 'real photos, footage and GIFs with their licences: `vp media search` asks free and open sources (NASA, The Met, Wikimedia Commons, Library of Congress, Pexels, Pixabay), `get` downloads a hit into `public/<media.dir>/` with a licence record next to it, `add` records a file you licensed yourself (paid stock, own photo, AI image), `check` is the gate (no record or a non-commercial / no-derivatives / unknown licence fails; share-alike, people, logos and realistic AI pause for a person; `clear` records that person), `credits` writes the credit lines for the description and Sources card. The kit draws them with @studio/video-core Photo, Cutout, Broll, Gif. See [docs/media.md](docs/media.md)',
  commands: [
    {name: 'media', file: 'media', usage: ['vp media search|get|add|clear|check|credits|list|wants   real images and footage with licence records'], ownHelp: true},
  ],
});
