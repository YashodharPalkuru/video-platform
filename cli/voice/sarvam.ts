// Sarvam Bulbul: Indian voices. The TTS response has no word timestamps (docs.sarvam.ai, checked 2026-12-10).
// Times are spread by character weight over the real audio length -> 'estimated'. Good enough for scene length,
// rough for marker-synced motion. A forced aligner would upgrade this to 'aligned'. UNTESTED here (no key).
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {Provider, env, probeDuration, proportional, toWav} from './common';

export const sarvam: Provider = {
  name: 'sarvam',
  label: 'Sarvam Bulbul',
  keys: ['SARVAM_API_KEY'],
  settings: {SARVAM_MODEL: 'bulbul:v3'},
  timestamps: 'estimated',
  async listVoices() {
    // bulbul:v3 speakers per docs.sarvam.ai (2026-12-10). No list endpoint.
    return 'shubh aditya ritu priya neha rahul pooja rohan simran kavya amit dev ishita shreya ratan varun manan sumit roopa kabir aayan ashutosh advait anand tanya tarun sunny mani gokul vijay shruti suhani mohit kavitha rehan soham rupali'
      .split(' ').map((id) => ({id, label: id}));
  },
  async synth({text, lang, voice, tokens, outWav, tmpDir}) {
    const r = await fetch('https://api.sarvam.ai/text-to-speech', {
      method: 'POST',
      headers: {'api-subscription-key': env('SARVAM_API_KEY'), 'content-type': 'application/json'},
      body: JSON.stringify({text, language_code: `${lang}-IN`, speaker: voice, model: process.env.SARVAM_MODEL ?? 'bulbul:v3', speech_sample_rate: 48000}),
    });
    if (!r.ok) throw new Error(`sarvam ${r.status}: ${await r.text()}`);
    const j = (await r.json()) as {audios: string[]};
    const raw = join(tmpDir, 's.wav');
    writeFileSync(raw, Buffer.from(j.audios[0], 'base64'));
    toWav(raw, outWav);
    return {times: proportional(tokens, probeDuration(outWav)), timing: 'estimated'};
  },
};
