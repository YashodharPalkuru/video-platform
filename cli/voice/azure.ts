// Azure AI Speech: wordBoundary events give audio offset + text offset per word. UNTESTED here (no key).
// npm i microsoft-cognitiveservices-speech-sdk   (optional dependency, loaded only when used)
import {Provider, env, servesLang, toWav} from './common';
import {join} from 'node:path';

export const azure: Provider = {
  name: 'azure',
  label: 'Azure AI Speech',
  /** Azure keys are tied to one region (e.g. eastus, westeurope, centralindia): set the key's own region. */
  keys: ['AZURE_SPEECH_KEY', 'AZURE_SPEECH_REGION'],
  timestamps: 'provider',
  async listVoices(lang) {
    const region = env('AZURE_SPEECH_REGION');
    const r = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/voices/list`, {headers: {'Ocp-Apim-Subscription-Key': env('AZURE_SPEECH_KEY')}});
    if (!r.ok) throw new Error(`azure voices ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const j = (await r.json()) as {ShortName: string; Locale: string; Gender: string; SecondaryLocaleList?: string[]}[];
    return j.filter((v) => servesLang(v.Locale, lang) || v.SecondaryLocaleList?.some((l) => servesLang(l, lang))).map((v) => ({id: v.ShortName, label: `${v.ShortName} (${v.Gender.toLowerCase()})`}));
  },
  async synth({text, voice, tokens, outWav, tmpDir}) {
    const sdk: any = await import('microsoft-cognitiveservices-speech-sdk' as string);
    const cfg = sdk.SpeechConfig.fromSubscription(env('AZURE_SPEECH_KEY'), env('AZURE_SPEECH_REGION'));
    cfg.speechSynthesisVoiceName = voice; // e.g. en-US-AndrewMultilingualNeural, hi-IN-SwaraNeural, te-IN-ShrutiNeural
    cfg.speechSynthesisOutputFormat = sdk.SpeechSynthesisOutputFormat.Riff48Khz16BitMonoPcm;
    const raw = join(tmpDir, 'az.wav');
    const synth = new sdk.SpeechSynthesizer(cfg, sdk.AudioConfig.fromAudioFileOutput(raw));
    const b: {off: number; t0: number; t1: number}[] = [];
    synth.wordBoundary = (_: unknown, e: any) => {
      if (e.boundaryType !== sdk.SpeechSynthesisBoundaryType.Word) return;
      b.push({off: e.textOffset, t0: e.audioOffset / 1e7, t1: (e.audioOffset + e.duration) / 1e7});
    };
    await new Promise<void>((res, rej) => synth.speakTextAsync(text, (r: any) => (synth.close(), r.errorDetails ? rej(new Error(r.errorDetails)) : res()), (e: any) => (synth.close(), rej(e))));
    toWav(raw, outWav);
    // Map boundaries to our tokens by text offset (a token may contain several boundaries, e.g. "27,572").
    return {
      times: tokens.map((tk) => {
        const in_ = b.filter((x) => x.off >= tk.start && x.off < tk.end);
        return in_.length ? {t0: Math.min(...in_.map((x) => x.t0)), t1: Math.max(...in_.map((x) => x.t1))} : {t0: NaN, t1: NaN};
      }),
      timing: 'provider',
    };
  },
};
