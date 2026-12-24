/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'notes',
  title: 'Notes',
  where: '`src/notes`, `vp notes`, `cli/notes.py`',
  order: 14,
  docs: 'docs/notes.md',
  summary: 'the notes a voice sings, read from a recording with nothing typed in: Sa, the scale, every swara with its time. `vp explainer sing` makes a music lesson video from them. The Python it needs installs itself on first use. See [docs/notes.md](docs/notes.md)',
  commands: [
    {name: 'notes', file: 'notes', usage: ['vp notes <recording> [--sa 146.8] [--out notes.json] | vp notes pieces | vp notes setup  the swaras sung in a recording, with their times'], ownHelp: true},
  ],
});
