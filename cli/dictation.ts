/**
 * vp dictation setup    download the speech models for the studio's mic (whisper.cpp, about 610 MB, once)
 * vp dictation status   what the studio's mic needs and whether it is ready
 * vp dictation test <audio-file> [--lang en]   transcribe a file the way the studio does
 */
import {createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync} from 'node:fs';
import {dirname} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {join} from 'node:path';
import {dictationStatus, transcribe, WHISPER_LIVE, WHISPER_MODEL, whisperDir, whisperModel} from '../src/studio/dictation';

const [cmd, ...rest] = process.argv.slice(2);
const arg = (k: string) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };

if (cmd === 'setup') {
  const st = dictationStatus();
  if (!st.bin) console.log(`whisper.cpp is not installed yet. ${st.command?.split(' && ')[0]}`);
  for (const [m, f] of [[WHISPER_MODEL, whisperModel()], [WHISPER_LIVE, join(whisperDir(), WHISPER_LIVE.name)]] as const) {
    if (existsSync(f)) { console.log(`model already here: ${f}`); continue; }
    mkdirSync(dirname(f), {recursive: true});
    console.log(`downloading ${m.name} (about ${m.mb} MB) from ${m.url}`);
    const r = await fetch(m.url);
    if (!r.ok || !r.body) { console.error(`download failed: HTTP ${r.status}`); process.exit(1); }
    const total = Number(r.headers.get('content-length') ?? 0);
    let got = 0, last = -1;
    const part = `${f}.part`;
    const counted = Readable.fromWeb(r.body as never).on('data', (b: Buffer) => {
      got += b.length;
      const pct = total ? Math.floor((got / total) * 10) * 10 : -1;
      if (pct !== last && pct >= 0) { last = pct; process.stdout.write(`${pct}% `); }
    });
    try { await pipeline(counted, createWriteStream(part)); } catch (e) { rmSync(part, {force: true}); console.error(`\ndownload failed: ${(e as Error).message}`); process.exit(1); }
    renameSync(part, f);
    console.log(`\nsaved ${f}`);
  }
  const now = dictationStatus();
  console.log(now.ready ? 'dictation ready: the studio mic now uses whisper.cpp on this computer' : `not ready yet: ${now.fix} ${now.command}`);
} else if (cmd === 'status' || !cmd) {
  const st = dictationStatus();
  console.log(`engine    whisper.cpp ${st.bin ?? '(not installed)'}\nmodel     ${st.model} ${st.modelReady ? '' : '(not downloaded)'}\nready     ${st.ready ? 'yes' : `no: ${st.fix} ${st.command}`}`);
} else if (cmd === 'test') {
  const file = rest.find((x) => !x.startsWith('--') && x !== arg('lang'));
  if (!file || !existsSync(file)) { console.error('usage: vp dictation test <audio-file> [--lang en]'); process.exit(2); }
  const t0 = Date.now();
  try { console.log(await transcribe(readFileSync(file), arg('lang'))); console.error(`(${((Date.now() - t0) / 1000).toFixed(1)} s)`); }
  catch (e) { console.error((e as Error).message); process.exit(1); }
} else { console.error('usage: vp dictation setup | status | test <audio-file> [--lang en]'); process.exit(2); }
