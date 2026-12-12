/**
 * Paid voice audition, capped: one short line per voice (200 characters max), estimate first, --confirm to spend.
 *   vp audition --lang en [--voices Todd,Marcus] [--text "..."] [--out out/audition] [--confirm]
 * Voices default to the narrator library (channel.yaml voices.library). Text: --text, else channel.yaml voices.auditionText[lang],
 * else an English fallback line. Clips are cached: re-running is free.
 */
import {OUT, loadChannel} from './channel';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {auditionCheck, capCheck, capsFromEnv, creditRate, usedThisMonth} from '../src/engine/gates';
import {auditionLibrary} from '../src/engine/voice-library';
import {loadEnv} from './env';
import {logLedger, moneyGate, readLedger} from './ledger';
import {tokenize} from './voice/common';
import {elevenlabs, elevenModel} from './voice/elevenlabs';

/** Fallback audition line when channel.yaml voices.auditionText has none for the language (English only). */
export const DEFAULT_AUDITION_TEXT: Record<string, string> = {
  en: 'Here is a short test line. It checks the pace, the tone and how clearly the numbers come through: twelve, two hundred, and three point five.',
};

const args = process.argv.slice(2);
const get = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
loadEnv();
const ch = loadChannel();
const lang = get('lang') ?? ch.baseLanguage;
const outDir = get('out') ?? join(OUT(), 'audition', lang);
const text = get('text') ?? ch.voices.auditionText?.[lang] ?? DEFAULT_AUDITION_TEXT[lang];
const lib = auditionLibrary(process.env.VOICE_LIBRARY ?? ch.voices.library);
const want = get('voices')?.split(',').map((s) => s.trim().toLowerCase());
const voices = (lib?.voices[lang] ?? []).filter((v) => !want || want.includes(v.name.toLowerCase()));
if (!text) { console.error(`no audition text for ${lang}: pass --text or set channel.yaml voices.auditionText.${lang}`); process.exit(2); }
if (!voices.length) { console.error(`nothing to audition for ${lang} (voices: ${want?.join(",") ?? "library"})`); process.exit(2); }

const caps = capsFromEnv(process.env, ch.budget);
const tooLong = auditionCheck(text, caps.auditionChars);
if (tooLong.length) { console.error(`${tooLong[0]}. Shorten --text.`); process.exit(1); }
const model = elevenModel(lang);
const jobs = voices.map((v) => {
  const id = createHash('sha1').update(`${v.voice_id}|${model}|${text}`).digest('hex').slice(0, 8);
  const wav = join(outDir, `${v.name.replace(/[^A-Za-z0-9]+/g, '-')}-${id}.wav`);
  return {v, wav, cached: existsSync(wav)};
});
const per = Math.ceil(text.length * creditRate(model));
const credits = jobs.filter((j) => !j.cached).length * per;
const used = usedThisMonth(readLedger(), 'elevenlabs');
console.log(`audition ${lang} (${model}): ${jobs.length} voices x ${text.length} chars; ${jobs.filter((j) => j.cached).length} cached; ~${credits} credits (this month ${used} of ${caps.perMonth})`);
const money = moneyGate('elevenlabs', credits, 'audition');
const over = [...capCheck(credits, used, caps), ...money.why];
if (over.length) { console.error(`not running:\n  - ${over.join('\n  - ')}`); process.exit(1); }
if (credits > 0 && !args.includes('--confirm')) { console.log('Dry run: nothing generated. Add --confirm to spend these credits.'); process.exit(0); }
if (!process.env.ELEVENLABS_API_KEY) { console.error('ELEVENLABS_API_KEY missing in .env'); process.exit(1); }
mkdirSync(outDir, {recursive: true});
for (const j of jobs) {
  if (j.cached) { console.log(`  ${j.v.name}: cached ${j.wav}`); continue; }
  const tmp = mkdtempSync(join(tmpdir(), 'aud-'));
  try {
    logLedger({at: new Date().toISOString(), provider: 'elevenlabs', slug: 'audition', lang, scene: j.v.name, voice: j.v.voice_id, model, chars: text.length, credits: per, kind: 'audition'});
    await elevenlabs.synth({text, lang, voice: j.v.voice_id, tokens: tokenize(text), outWav: j.wav, tmpDir: tmp});
    console.log(`  ${j.v.name}: ${j.wav}`);
  } catch (e) {
    console.error(`  ${j.v.name}: FAILED ${(e as Error).message.slice(0, 200)}`);
  } finally {
    rmSync(tmp, {recursive: true, force: true});
  }
}
