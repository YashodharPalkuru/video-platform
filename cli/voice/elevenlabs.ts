// ElevenLabs: /with-timestamps returns per-character start/end times for the input text. Paid: gated in scripts/voice.ts (see src/engine/gates.ts).
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {Provider, env, fromCharTimes, toWav} from './common';

/** Model per language: ELEVENLABS_MODEL_<LANG>, else ELEVENLABS_MODEL, else v3 for Telugu and Multilingual v2 for the rest. */
/** Models chosen in channel.yaml voices.default.<lang>.model (filled by the voice step). Env vars still win. */
export const channelModels: Record<string, string> = {};
export const elevenModel = (lang: string) =>
  process.env[`ELEVENLABS_MODEL_${lang.toUpperCase()}`] ?? channelModels[lang] ?? process.env.ELEVENLABS_MODEL ?? (lang === 'te' ? 'eleven_v3' : 'eleven_multilingual_v2');

/** Request body. Multilingual v2 rejects language_code (it detects the language), so send it only to other models. */
export const elevenBody = (text: string, model: string, lang: string) =>
  model.startsWith('eleven_multilingual_v2') ? {text, model_id: model} : {text, model_id: model, language_code: lang};

export const elevenlabs: Provider = {
  name: 'elevenlabs',
  label: 'ElevenLabs',
  keys: ['ELEVENLABS_API_KEY'],
  settings: {ELEVENLABS_MODEL: 'eleven_v3'},
  timestamps: 'provider',
  async listVoices() {
    const r = await fetch('https://api.elevenlabs.io/v1/voices', {headers: {'xi-api-key': env('ELEVENLABS_API_KEY')}});
    if (!r.ok) throw new Error(`elevenlabs voices ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const j = (await r.json()) as {voices: {voice_id: string; name: string; labels?: Record<string, string>}[]};
    return j.voices.map((v) => ({id: v.voice_id, label: v.name, note: Object.values(v.labels ?? {}).join(', ')}));
  },
  async synth({text, voice, tokens, outWav, tmpDir, lang}) {
    const model = elevenModel(lang);
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: {'xi-api-key': env('ELEVENLABS_API_KEY'), 'content-type': 'application/json'},
      body: JSON.stringify(elevenBody(text, model, lang)),
    });
    if (!r.ok) throw new Error(`elevenlabs ${r.status}: ${await r.text()}`);
    const j = (await r.json()) as {audio_base64: string; alignment: {characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[]}};
    const mp3 = join(tmpDir, 'el.mp3');
    writeFileSync(mp3, Buffer.from(j.audio_base64, 'base64'));
    toWav(mp3, outWav);
    const a = j.alignment;
    if (a.characters.join('') !== text) console.warn('  ! alignment text differs from input; times may drift');
    return {times: fromCharTimes(tokens, a.character_start_times_seconds, a.character_end_times_seconds), timing: 'provider'};
  },
};
