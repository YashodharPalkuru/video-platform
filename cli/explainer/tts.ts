/** The ElevenLabs voice. */
import type {Alignment} from '../../src/explainer/timing';
import {unreadable} from '../../src/explainer/speech';
import {voiceCredits} from '../../src/ledger/paid';
import {appendCostEntry} from '../../src/ledger/store';
import {die} from './command';
import type {VideoContext} from './video';

function cost(c: VideoContext, kind: 'voice' | 'audition', chars: number, voice: string) {
  const {ledger, slug, lang, voiceModel} = c;
  appendCostEntry(ledger, {at: new Date().toISOString(), provider: 'elevenlabs', kind, slug: kind === 'voice' ? slug : 'audition', lang, voice, chars, credits: voiceCredits(chars, voiceModel().model), model: voiceModel().model});
}
/** Paid text to speech with word timings; the charge is written to the ledger before anything after it can fail. */
export async function tts(c: VideoContext, text: string, voice: string, kind: 'voice' | 'audition'): Promise<{audio_base64: string; alignment: Alignment}> {
  const key = process.env.ELEVENLABS_API_KEY || die('no ELEVENLABS_API_KEY: add it in the studio (Settings, Accounts and keys) or the channel .env');
  const {model, lang: vlang} = c.voiceModel(text), no = unreadable(text, model);
  if (no) die(`not started, nothing was charged: ${no}`);
  const body = model.startsWith('eleven_multilingual_v2') || !vlang ? {text, model_id: model} : {text, model_id: model, language_code: vlang};
  const r = await fetch(`${process.env.ELEVENLABS_API_BASE ?? 'https://api.elevenlabs.io'}/v1/text-to-speech/${encodeURIComponent(voice)}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST', headers: {'xi-api-key': key, 'content-type': 'application/json'}, body: JSON.stringify(body)});
  if (r.status === 402) die('ElevenLabs says payment required: library voices need a paid plan (premade voices work on the free plan)');
  if (!r.ok) die(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 300)}`);
  cost(c, kind, text.length, voice); // charged now: recorded before anything after it can fail
  return r.json() as never;
}
