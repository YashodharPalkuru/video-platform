// Google Cloud TTS v1beta1: an SSML <mark> before every word; timepoints come back per mark.
// Studio voices do not support <mark>. If a voice returns no timepoints, times fall back to 'estimated'.
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {Provider, env, probeDuration, proportional, toWav} from './common';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const LOCALE: Record<string, string> = {en: 'en-US', hi: 'hi-IN', te: 'te-IN'};
const base = 'https://texttospeech.googleapis.com';

export const google: Provider = {
  name: 'google',
  label: 'Google Cloud TTS',
  keys: ['GOOGLE_TTS_API_KEY'],
  timestamps: 'provider',
  async listVoices(lang) {
    const r = await fetch(`${base}/v1/voices?languageCode=${LOCALE[lang] ?? lang}&key=${env('GOOGLE_TTS_API_KEY')}`);
    if (!r.ok) throw new Error(`google voices ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const j = (await r.json()) as {voices?: {name: string; ssmlGender: string; languageCodes: string[]}[]};
    const tier = (n: string) => (/Studio/.test(n) ? 'Studio: no word timing' : /Chirp3-HD|Chirp-HD/.test(n) ? 'Chirp HD: word timing unconfirmed' : /Neural2/.test(n) ? 'Neural2' : /Wavenet/.test(n) ? 'WaveNet' : /Standard/.test(n) ? 'Standard' : '');
    return (j.voices ?? [])
      .filter((v) => v.languageCodes.includes(LOCALE[lang] ?? lang))
      .map((v) => ({id: v.name, label: `${v.name} (${v.ssmlGender.toLowerCase()})`, note: tier(v.name)}))
      .sort((a, b) => a.id.localeCompare(b.id));
  },
  async synth({voice, lang, tokens, outWav, tmpDir}) {
    const languageCode = /^[a-z]{2,3}-[A-Z]{2}/.exec(voice)?.[0] ?? LOCALE[lang];
    const ssml = `<speak>${tokens.map((t, i) => `<mark name="w${i}"/>${esc(t.text)}`).join(' ')}<mark name="end"/></speak>`;
    const r = await fetch(`${base}/v1beta1/text:synthesize?key=${env('GOOGLE_TTS_API_KEY')}`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({input: {ssml}, voice: {languageCode, name: voice}, audioConfig: {audioEncoding: 'LINEAR16', sampleRateHertz: 48000}, enableTimePointing: ['SSML_MARK']}),
    });
    if (!r.ok) throw new Error(`google ${r.status}: ${(await r.text()).slice(0, 400)}`);
    const j = (await r.json()) as {audioContent: string; timepoints?: {markName: string; timeSeconds: number}[]};
    const raw = join(tmpDir, 'g.wav');
    writeFileSync(raw, Buffer.from(j.audioContent, 'base64'));
    toWav(raw, outWav);
    const total = probeDuration(outWav);
    if (!j.timepoints?.length) {
      console.warn(`  ! ${voice} returned no word timepoints: timing estimated. Pick a Standard/WaveNet/Neural2 voice for exact sync.`);
      return {times: proportional(tokens, total), timing: 'estimated'};
    }
    const tp = Object.fromEntries(j.timepoints.map((t) => [t.markName, t.timeSeconds]));
    return {times: tokens.map((_, i) => ({t0: tp[`w${i}`] ?? 0, t1: tp[`w${i + 1}`] ?? tp.end ?? total})), timing: 'provider'};
  },
};
