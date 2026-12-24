/**
 * What can turn the owner's talking into text. Whisper on this computer is the default: free, and the sound stays here.
 * To add one: an entry in ENGINES. Settings lists it, and the mic uses it once it is chosen (studio.json `dictation`).
 */
import {statSync} from 'node:fs';
import {join} from 'node:path';
import type {DictationEngine} from './api-types';
import {cleanTranscript, dictationStatus, downloadModel, transcribe, WHISPER_LIVE, WHISPER_MODEL, whisperDir, whisperLang, whisperModel, type WhisperModel} from './dictation';
import {readConfig, setDictation} from './workspaces';

/** Keys the engine may use: the channel's .env over the studio's own environment. */
export type Keys = Record<string, string | undefined>;
type Common = {id: string; label: string; about: string};
type Here = Common & {model: WhisperModel};
type Online = Common & {company: string; /** USD for a minute of talking. */ perMinute: number; key: string; /** Where the owner puts the key. */ needs: string;
  /** Used only when the owner chose to pay this company by key. */
  allowed?: (k: Keys) => boolean; send: (audio: Blob, name: string, lang: string, key: string) => Promise<string>};
export type Engine = Here | Online;

const HF = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main';
const isHere = (e: Engine): e is Here => 'model' in e;
/** The answer's words, or the service's own reason. */
const words = async (r: Response) => {
  const j = await r.json().catch(() => ({})) as {text?: string; detail?: {message?: string} | string; error?: {message?: string}};
  if (!r.ok) throw new Error((typeof j.detail === 'string' ? j.detail : j.detail?.message) ?? j.error?.message ?? `HTTP ${r.status}`);
  return j.text ?? '';
};
const post = (url: string, headers: Record<string, string>, form: Record<string, string>, file: Blob, name: string) => {
  const b = new FormData();
  for (const [k, v] of Object.entries(form)) b.append(k, v);
  b.append('file', file, name);
  return fetch(url, {method: 'POST', headers, body: b, signal: AbortSignal.timeout(60_000)}).then(words);
};

/** Prices: elevenlabs.io/pricing/api and developers.openai.com/api/docs/models/gpt-transcribe, read 23 Dec 2026. */
export const ENGINES: Engine[] = [
  {id: 'whisper-turbo', label: 'Whisper turbo', about: 'Fast and accurate for English.', model: WHISPER_MODEL},
  {id: 'whisper-large', label: 'Whisper large', about: 'Slower, and needs more memory. Worth a try when turbo mishears you.', model: {name: 'ggml-large-v3-q5_0.bin', url: `${HF}/ggml-large-v3-q5_0.bin`, mb: 1080}},
  {id: 'whisper-small', label: 'Whisper small', about: 'The quickest and lightest, with more mistakes.', model: {name: 'ggml-small-q5_1.bin', url: `${HF}/ggml-small-q5_1.bin`, mb: 181}},
  {id: 'elevenlabs', label: 'ElevenLabs Scribe', about: 'Much better at Telugu and Hindi, by its maker\'s own test.', company: 'ElevenLabs', perMinute: 0.2 / 60, key: 'ELEVENLABS_API_KEY', needs: 'Add the ElevenLabs key in Accounts and keys',
    send: (f, name, lang, key) => post(`${process.env.ELEVENLABS_API_BASE ?? 'https://api.elevenlabs.io'}/v1/speech-to-text`, {'xi-api-key': key}, {model_id: 'scribe_v2', tag_audio_events: 'false', ...(lang === 'auto' ? {} : {language_code: lang})}, f, name)},
  {id: 'openai', label: 'OpenAI Transcribe', about: 'Handles English mixed with another language.', company: 'OpenAI', perMinute: 0.0045, key: 'OPENAI_API_KEY', needs: 'Add an OpenAI API key for ChatGPT in Accounts and keys', allowed: (k) => k.STUDIO_CODEX_API_KEY === '1',
    send: (f, name, lang, key) => post(`${process.env.OPENAI_API_BASE ?? 'https://api.openai.com'}/v1/audio/transcriptions`, {authorization: `Bearer ${key}`}, {model: 'gpt-transcribe', ...(lang === 'auto' ? {} : {'languages[]': lang})}, f, name)},
];
export const DEFAULT_ENGINE = ENGINES[0].id;
export const engineOf = (id?: string) => ENGINES.find((e) => e.id === id) ?? ENGINES[0];
export const chosenEngine = () => engineOf(readConfig().dictation);

const modelFile = (e: Here) => (e.id === DEFAULT_ENGINE ? whisperModel() : join(whisperDir(), e.model.name));
const keyOf = (e: Online, k: Keys) => (e.allowed && !e.allowed(k) ? undefined : k[e.key] || undefined);
/** Downloads going on: engine id → 0-1, or why it failed. */
const getting = new Map<string, number | string>();

export const engineViews = (k: Keys): DictationEngine[] => ENGINES.map((e) => {
  const base = {id: e.id, label: e.label, about: e.about, chosen: e === chosenEngine()};
  if (!isHere(e)) { const ok = !!keyOf(e, k); return {...base, ready: ok, online: {company: e.company, perMinute: e.perMinute}, ...(ok ? {} : {fix: e.needs})}; }
  const st = dictationStatus(modelFile(e), e.model.mb), g = getting.get(e.id);
  return {...base, ready: st.ready, mb: e.model.mb, ...(typeof g === 'number' ? {downloading: g} : typeof g === 'string' ? {failed: g} : {}),
    ...(st.ready ? {} : st.bin ? {download: true, fix: 'Not on this computer yet'} : {fix: e.id === DEFAULT_ENGINE ? `${st.fix} ${st.command}` : 'Needs whisper.cpp on the studio computer first'})};
});

export const choose = (id: string, k: Keys) => {
  const v = engineViews(k).find((e) => e.id === id);
  if (!v) throw new Error('no such speech-to-text');
  if (!v.ready) throw new Error(`${v.label} is not ready: ${v.fix}`);
  setDictation(id === DEFAULT_ENGINE ? undefined : id);
};
/** Fetches a model in the background; engineViews tells how far it is. The small model for the live words comes along. */
export const download = (id: string) => {
  const e = ENGINES.find((x) => x.id === id);
  if (!e || !isHere(e)) throw new Error('nothing to download for that');
  if (typeof getting.get(id) === 'number') return;
  getting.set(id, 0);
  void downloadModel(e.model, (p) => getting.set(id, p)).then(() => downloadModel(WHISPER_LIVE)).then(() => { getting.delete(id); }, (x: Error) => { getting.set(id, x.message); });
};

const EXT: Record<string, string> = {'audio/mp4': 'm4a', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/mpeg': 'mp3'};
export type Heard = {text: string; engine: Engine; /** The chosen one failed and Whisper here did it: why. */ instead?: string; /** Paid for. */ online?: Online};
/**
 * The recording as text, by the chosen engine. The live words while talking always come from this computer, so talking
 * is paid for once. When a service fails, Whisper here takes over if it is ready: the owner's words are not lost.
 */
export const hear = async (audio: Buffer, o: {type?: string; lang?: string; live?: boolean; keys: Keys; /** Why this one may not be paid for now. */ barred?: (e: Online) => string | undefined}): Promise<Heard> => {
  const e = chosenEngine();
  if (isHere(e)) return {engine: e, text: await transcribe(audio, o.lang, o.live, undefined, modelFile(e))};
  if (o.live) { try { statSync(join(whisperDir(), WHISPER_LIVE.name)); } catch { return {engine: e, text: ''}; } return {engine: e, text: await transcribe(audio, o.lang, true, undefined, join(whisperDir(), WHISPER_LIVE.name))}; }
  try {
    const key = keyOf(e, o.keys), no = key ? o.barred?.(e) : e.needs;
    if (no) throw new Error(no);
    const type = (o.type ?? 'audio/webm').split(';')[0].trim();
    return {engine: e, online: e, text: cleanTranscript(await e.send(new Blob([new Uint8Array(audio)], {type}), `speech.${EXT[type] ?? 'webm'}`, whisperLang(o.lang), key!))};
  } catch (x) {
    const why = (x as Error).message;
    if (!dictationStatus().ready) throw new Error(`${e.label}: ${why}`);
    return {engine: ENGINES[0], instead: `${e.label} did not work (${why}), so Whisper on the studio computer wrote this.`, text: await transcribe(audio, o.lang)};
  }
};
