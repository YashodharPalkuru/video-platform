// FREE DRAFT VOICE ON WINDOWS: the voices built into Windows (System.Speech / SAPI 5), offline, no account, no credits.
// The Windows counterpart of macOS `say` (./draft.ts). For TESTING ONLY, like the Mac draft voice: check script,
// pacing and visuals before any paid voice. Voices come with Windows language packs: Settings > Time & language >
// Speech > Manage voices (en-IN, hi-IN; Telugu only where Windows offers it, else use --provider espeak).
// Overrides: SAPI_VOICE_<LANG> (voice name, e.g. "Microsoft Heera Desktop"), SAPI_RATE_<LANG> (-10..10, default -1).
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {Provider, probeDuration, proportional, toWav, voiceLocale} from './common';

const psq = (s: string) => `'${s.replace(/'/g, "''")}'`;
const rate = (lang: string) => process.env[`SAPI_RATE_${lang.toUpperCase()}`] ?? process.env.SAPI_RATE ?? '-1';

/**
 * The PowerShell that speaks a UTF-8 text file into a WAV. Voice: the name given, else the first enabled voice of the
 * language's locale (hi -> hi-IN), else of the language (hi-*). No voice for the language is an error, never English.
 */
export const sapiScript = (o: {textFile: string; outWav: string; lang: string; voice?: string; rate?: string}) => [
  'Add-Type -AssemblyName System.Speech',
  '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
  `$want = ${psq(o.voice ?? '')}; $loc = ${psq(voiceLocale(o.lang))}; $base = ${psq(o.lang.split('-')[0].toLowerCase())}`,
  '$all = $s.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo }',
  '$v = if ($want) { $all | Where-Object { $_.Name -eq $want } | Select-Object -First 1 }',
  'if (-not $v) { $v = $all | Where-Object { $_.Culture.Name -eq $loc } | Select-Object -First 1 }',
  'if (-not $v) { $v = $all | Where-Object { $_.Culture.TwoLetterISOLanguageName -eq $base } | Select-Object -First 1 }',
  `if (-not $v) { [Console]::Error.WriteLine("no Windows voice for $loc"); exit 3 }`,
  '$s.SelectVoice($v.Name)',
  `$s.Rate = ${Number(o.rate ?? '-1') | 0}`,
  `$s.SetOutputToWaveFile(${psq(o.outWav)})`,
  `$s.Speak([IO.File]::ReadAllText(${psq(o.textFile)}, [Text.Encoding]::UTF8))`,
  '$s.Dispose()',
  'Write-Output $v.Name',
].join('\n');

/** powershell.exe -EncodedCommand: the script as UTF-16LE base64, so no quoting survives the command line by luck. */
export const encodedPs = (script: string) => ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];

/** Speak text to a WAV with a Windows voice; returns the voice name used. */
export const sapiSpeak = (o: {text: string; lang: string; voice?: string; outWav: string; tmpDir: string; rate?: string}) => {
  const tf = join(o.tmpDir, 'sapi.txt');
  writeFileSync(tf, o.text, 'utf8');
  try {
    return execFileSync('powershell.exe', encodedPs(sapiScript({textFile: tf, outWav: o.outWav, lang: o.lang, voice: o.voice, rate: o.rate ?? rate(o.lang)})), {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();
  } catch (e) {
    const err = String((e as {stderr?: string}).stderr ?? (e as Error).message).trim();
    throw new Error(/no Windows voice/.test(err) ? `${err}: add one in Settings > Time & language > Speech, or use --provider espeak` : `Windows voice failed: ${err.split('\n').pop()}`);
  }
};

export const sapi: Provider = {
  name: 'sapi',
  label: 'Draft (Windows voices, free)',
  keys: [],
  timestamps: 'estimated',
  cacheTag: (lang) => `rate ${rate(lang)}`,
  async listVoices(lang) {
    const v = process.env[`SAPI_VOICE_${lang.toUpperCase()}`] ?? '';
    return [{id: v || 'auto', label: v ? `Windows ${v}` : `Windows voice for ${voiceLocale(lang)}`}];
  },
  async synth({text, lang, voice, tokens, outWav, tmpDir}) {
    if (process.platform !== 'win32') throw new Error('the sapi voice needs Windows; on macOS use draft, on Linux espeak');
    const raw = join(tmpDir, 'sapi.wav');
    sapiSpeak({text, lang, voice: (voice && voice !== 'auto' ? voice : undefined) ?? process.env[`SAPI_VOICE_${lang.toUpperCase()}`], outWav: raw, tmpDir});
    toWav(raw, outWav);
    return {times: proportional(tokens, probeDuration(outWav)), timing: 'estimated'};
  },
};
