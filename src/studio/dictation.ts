/**
 * Dictation on the studio computer: our own speech-to-text, not the browser's (no audio goes to Google or Apple).
 * The app records the mic, POSTs the audio to /api/transcribe, and this turns it into text with whisper.cpp
 * (`whisper-cli`, Metal on Apple silicon, also on Windows and Linux) and an OpenAI Whisper model kept in
 * ~/.cache/video-platform/whisper/. ffmpeg turns whatever the browser recorded (webm/opus, mp4/aac) into 16 kHz wav.
 *
 * This is the default; src/studio/dictation-engines.ts lists what the owner can choose instead.
 *
 * Install once: `brew install whisper-cpp` (Windows: the whisper.cpp release zip on PATH), then `vp dictation setup`
 * downloads the models (large-v3-turbo q5_0, about 550 MB, for the final text; base q5_1, 60 MB, for the live words). STUDIO_WHISPER_BIN / STUDIO_WHISPER_MODEL override both.
 */
import {spawn, spawnSync} from 'node:child_process';
import {createWriteStream, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {homedir, tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';

export type WhisperModel = {name: string; url: string; mb: number};
export const WHISPER_MODEL: WhisperModel = {name: 'ggml-large-v3-turbo-q5_0.bin', url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin', mb: 547};
/** The small model for the live words while you talk (about 0.4 s a pass on an M1); the big one does the final text. */
export const WHISPER_LIVE: WhisperModel = {name: 'ggml-base-q5_1.bin', url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin', mb: 60};
export const whisperLiveModel = () => { const f = join(whisperDir(), WHISPER_LIVE.name); return existsSync(f) ? f : whisperModel(); };
export const whisperDir = () => process.env.VP_WHISPER_DIR ?? join(homedir(), '.cache', 'video-platform', 'whisper');
export const whisperModel = () => process.env.STUDIO_WHISPER_MODEL ?? join(whisperDir(), WHISPER_MODEL.name);

const onPath = (bin: string) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [bin], {encoding: 'utf8'}).status === 0;
/** whisper.cpp's command line tool: env, PATH, then Homebrew's folders (a GUI-started studio may lack them on PATH). */
export const whisperBin = (): string | null => {
  if (process.env.STUDIO_WHISPER_BIN) return process.env.STUDIO_WHISPER_BIN;
  for (const b of ['whisper-cli', 'whisper-cpp']) if (onPath(b)) return b;
  for (const p of ['/opt/homebrew/bin/whisper-cli', '/usr/local/bin/whisper-cli']) if (existsSync(p)) return p;
  return null;
};

export type DictationStatus = {ready: boolean; engine: 'whisper.cpp'; bin: string | null; model: string; modelReady: boolean; fix?: string; command?: string};
export const dictationStatus = (model = whisperModel(), mb = WHISPER_MODEL.mb + WHISPER_LIVE.mb): DictationStatus => {
  const bin = whisperBin();
  const modelReady = existsSync(model);
  const install = process.platform === 'darwin' ? 'brew install whisper-cpp' : process.platform === 'win32' ? 'download whisper-bin-x64.zip from github.com/ggml-org/whisper.cpp/releases and put whisper-cli.exe on PATH' : 'build whisper.cpp (github.com/ggml-org/whisper.cpp) and put whisper-cli on PATH';
  if (!bin) return {ready: false, engine: 'whisper.cpp', bin, model, modelReady, fix: 'Install whisper.cpp, then download the model:', command: `${install} && vp dictation setup`};
  if (!modelReady) return {ready: false, engine: 'whisper.cpp', bin, model, modelReady, fix: `Download the speech models (about ${mb} MB) once`, command: 'vp dictation setup'};
  return {ready: true, engine: 'whisper.cpp', bin, model, modelReady};
};

/** Fetch a model into whisperDir(). `on` hears 0-1. A part file never passes for a model. */
export const downloadModel = async (m: WhisperModel, on?: (done: number) => void) => {
  const f = join(whisperDir(), m.name), part = `${f}.part`;
  if (existsSync(f)) return f;
  mkdirSync(whisperDir(), {recursive: true});
  const r = await fetch(m.url);
  if (!r.ok || !r.body) throw new Error(`download failed: HTTP ${r.status}`);
  const total = Number(r.headers.get('content-length') ?? 0);
  let got = 0;
  try {
    await pipeline(Readable.fromWeb(r.body as never).on('data', (b: Buffer) => { got += b.length; if (total) on?.(got / total); }), createWriteStream(part));
    if (total && statSync(part).size !== total) throw new Error('it did not arrive whole');
  } catch (e) { rmSync(part, {force: true}); throw new Error(`download failed: ${(e as Error).message}`); }
  renameSync(part, f);
  return f;
};

/** "en-IN" → "en"; "auto" lets Whisper detect it (Hindi, Telugu and English all work). */
export const whisperLang = (l?: string) => { const x = (l ?? 'auto').toLowerCase().split('-')[0]; return /^[a-z]{2,3}$/.test(x) ? x : 'auto'; };

const run = (bin: string, args: string[], timeoutMs: number) => new Promise<{code: number | null; out: string; err: string}>((resolve) => {
  const p = spawn(bin, args, {stdio: ['ignore', 'pipe', 'pipe']});
  let out = '', err = '';
  p.stdout.on('data', (b) => { out += b; }); p.stderr.on('data', (b) => { err += b; });
  const t = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
  p.on('error', (e) => { err += e.message; });
  p.on('close', (code) => { clearTimeout(t); resolve({code, out, err}); });
});

/** Whisper's text, tidied: no [BLANK_AUDIO]/(music) tags, one line. */
export const cleanTranscript = (s: string) => s.replace(/\[[^\]]*\]|\([^)]*(music|noise|silence|blank)[^)]*\)/gi, ' ').replace(/\s+/g, ' ').trim();

let queue: Promise<unknown> = Promise.resolve();
/** Audio bytes from the browser → text. One at a time (the model takes most of the memory on an 8 GB Mac). `model`: the final text's, unless `live`. */
export const transcribe = (audio: Buffer, lang?: string, live = false, timeoutMs = 120_000, model = whisperModel()) => {
  const job = queue.then(async () => {
    const st = dictationStatus(model);
    if (!st.ready) throw Object.assign(new Error(`dictation is not set up on the studio computer: ${st.fix} ${st.command}`), {code: 409});
    const dir = mkdtempSync(join(tmpdir(), 'vp-dictation-'));
    try {
      const inF = join(dir, 'in'); const wav = join(dir, 'in.wav');
      writeFileSync(inF, audio);
      const ff = await run('ffmpeg', ['-v', 'error', '-y', '-i', inF, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], 60_000);
      if (ff.code !== 0) throw new Error(`could not read the recording: ${ff.err.trim().split('\n').at(-1) ?? 'ffmpeg failed'}`);
      const w = await run(st.bin!, ['-m', live && !process.env.STUDIO_WHISPER_MODEL ? whisperLiveModel() : st.model, '-f', wav, '-l', whisperLang(lang), '-nt', '-np'], timeoutMs);
      if (w.code !== 0) throw new Error(`whisper failed: ${w.err.trim().split('\n').at(-1) ?? `exit ${w.code}`}`);
      return cleanTranscript(w.out);
    } finally { rmSync(dir, {recursive: true, force: true}); }
  });
  queue = job.catch(() => {});
  return job;
};
