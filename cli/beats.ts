/**
 * vp beats <audio> [--out grid.json]   beat grid of a track: tempo, beats on an even grid, bar starts (librosa)
 * vp beats setup                       install the beat finder now (it also installs itself on first use)
 */
import {writeFileSync} from 'node:fs';
import {analyseBeats, setupBeats, BEATS_VENV} from '../src/beats/run';

const [a, ...rest] = process.argv.slice(2);
const out = rest.includes('--out') ? rest[rest.indexOf('--out') + 1] : undefined;
try {
  if (!a || a === '--help') { console.log('vp beats <audio> [--out grid.json] | vp beats setup'); process.exit(a ? 0 : 2); }
  if (a === 'setup') { setupBeats(); console.log(`ok: beat finder ready (${BEATS_VENV})`); process.exit(0); }
  const r = analyseBeats(a);
  if (!r.grid) { console.log(`${a}: only ${r.found} beats found, no steady beat (ambient or free-time music): cuts stay on the voice`); process.exit(0); }
  const g = r.grid;
  console.log(`${a}: ${g.bpm} BPM (librosa said ${r.tempo}), ${r.found} beats found, grid fit ${g.fitMs} ms, bars of ${g.barBeats} start on beat ${g.downbeat}`);
  if (out) { writeFileSync(out, JSON.stringify(g, null, 2) + '\n'); console.log(`wrote ${out}`); }
} catch (e) { console.error(`vp beats: ${(e as Error).message}`); process.exit(1); }
