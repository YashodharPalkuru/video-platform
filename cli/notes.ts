/**
 * vp notes <recording> [--sa 146.8] [--out notes.json]   the notes a voice sings (sound or video): Sa, scale, every swara and its time
 * vp notes pieces                                        the exercises, ragas and songs whose notes are known, and what each is for
 * vp notes setup                                         install the note reader now (it also installs itself on first use)
 */
import {writeFileSync} from 'node:fs';
import {LESSON_IDS, lessonKind} from '../src/notes/lessons';
import {keyOf, say} from '../src/notes/names';
import {loadPieces} from '../src/notes/piece-library';
import {SA_CLEAR} from '../src/notes/read';
import {setupNotes, songOf} from '../src/notes/run';
import {platformRoot} from '../src/scaffold/channel';

const [a, ...rest] = process.argv.slice(2);
const opt = (k: string) => (rest.includes(`--${k}`) ? rest[rest.indexOf(`--${k}`) + 1] : undefined);
try {
  if (!a || a === '--help') { console.log('vp notes <recording> [--sa 146.8] [--out notes.json] | vp notes pieces | vp notes setup'); process.exit(a ? 0 : 2); }
  if (a === 'setup') { setupNotes(); console.log('ok: note reader ready'); process.exit(0); }
  if (a === 'pieces') {
    for (const p of loadPieces(platformRoot(), process.cwd())) console.log(`${p.id.padEnd(24)} ${p.title.en}${p.raga && p.raga.en !== p.title.en ? ` (${p.raga.en})` : ''}: ${LESSON_IDS.filter((k) => lessonKind(k).fits?.(p) ?? true).join(', ')}${p.unchecked.length ? `  [not checked: ${p.unchecked.join(', ')}]` : ''}`);
    process.exit(0);
  }
  const sa = opt('sa') === undefined ? undefined : Number(opt('sa'));
  if (sa !== undefined && !(sa >= 60 && sa <= 600)) throw new Error(`--sa ${opt('sa')}: the pitch of Sa in Hz, 60 to 600`);
  const s = songOf(a, {sa});
  console.log(`${a}: Sa is ${s.sa} Hz (${keyOf(s.sa)})${s.drone ? ', over a tanpura' : ''}, ${s.notes.length} notes`);
  if (s.saClear < SA_CLEAR) console.log('  not sure which note is Sa: ask the singer, then give it with --sa');
  console.log(s.notes.map((n) => `  ${n.t.toFixed(2).padStart(7)} s  ${say(n).padEnd(4)} ${n.d.toFixed(2)} s`).join('\n'));
  if (opt('out')) { writeFileSync(opt('out')!, JSON.stringify(s) + '\n'); console.log(`wrote ${opt('out')}`); }
} catch (e) { console.error(`vp notes: ${(e as Error).message}`); process.exit(1); }
