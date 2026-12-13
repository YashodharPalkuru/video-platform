/**
 * Voice pipeline: storyboard narration -> per-scene WAV + word timestamps + marker times, per language.
 *   vp voice <video> [--lang en,te]              FREE draft voice (macOS say, Windows voices, else espeak), the default
 *   vp voice <video> --final [--confirm]         storyboard/library voice (ElevenLabs): gated, see src/engine/gates.ts
 *   [--provider google] [--voice-en <id>] [--force]
 * Output: public/voice/<slug>/<lang>/<scene>.wav and manifest.json (read by calculateMetadata).
 * Cached by hash of text+provider+voice: re-running only pays for changed lines.
 */
import {isMain} from '../src/host/os';
import {PUBLIC, loadChannel, storyboardPath} from './channel';
import {parseBeats, seedStoryboard} from '../src/engine/seed';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {basename, dirname, join} from 'node:path';
import {Storyboard, Lang, MARKER_RE} from '../src/schema/storyboard';
import {expandNarration} from '../src/engine/quantities';
import {libraryDefault, loadLibrary} from '../src/engine/voice-library';
import type {VoiceManifest, SceneVoice} from '../src/engine/voice-types';
import {Provider, tokenize} from './voice/common';
import {loadEnv} from './env';
import {align} from './align';
import {probeDuration} from './voice/common';
import {espeak} from './voice/espeak';
import {channelModels, elevenlabs, elevenModel} from './voice/elevenlabs';
for (const [lang, v] of Object.entries(loadChannel().voices.default)) if (v.provider === 'elevenlabs' && v.model) channelModels[lang] = v.model;
import {draft} from './voice/draft';
import {sapi} from './voice/sapi';
import {capCheck, capsFromEnv, creditRate, estimate, fmtEstimate, isPaid, paidGate, usedThisMonth, type Estimate} from '../src/engine/gates';
import {logLedger, moneyGate, readLedger} from './ledger';
import {google} from './voice/google';
import {azure} from './voice/azure';
import {sarvam} from './voice/sarvam';

export const PROVIDERS: Record<string, Provider> = {draft, sapi, espeak, elevenlabs, google, azure, sarvam};


/** Remove {#markers}; return clean text and each marker's char offset in it. */
export const splitMarkers = (narr: string) => {
  let text = '';
  const at: Record<string, number> = {};
  let last = 0;
  for (const m of narr.matchAll(MARKER_RE)) {
    text += narr.slice(last, m.index);
    at[m[1]] = text.length;
    last = m.index! + m[0].length;
  }
  text += narr.slice(last);
  const lead = text.length - text.trimStart().length;
  for (const k in at) at[k] = Math.max(0, at[k] - lead);
  return {text: text.trim(), at};
};

/** Pick a sensible default voice: prefer voices with word timing (Neural2 > WaveNet > Standard), skip Studio/Chirp. */
const pickVoice = async (p: Provider, lang: string) => {
  const vs = await p.listVoices(lang);
  const rank = (id: string) => (/Studio|Chirp/.test(id) ? 9 : /Neural2/.test(id) ? 0 : /Wavenet/.test(id) ? 1 : /Standard/.test(id) ? 2 : 3);
  return [...vs].sort((a, b) => rank(a.id) - rank(b.id))[0]?.id;
};

export type VoiceOpts = {provider?: string; voice?: string; voices?: Record<string, string>; force?: boolean; final?: boolean; confirm?: boolean; file?: string};


/** Model that goes into the cache key and the estimate (so switching model re-generates, and is priced). */
const modelOf = (provider: string, lang: string) => (provider === 'elevenlabs' ? elevenModel(lang) : '');

type Job = {lang: Lang; providerName: string; p: Provider; voice: string; dir: string; mfPath: string; old: VoiceManifest | null;
  lines: {s: Storyboard['scenes'][number]; text: string; at: Record<string, number>; hash: string; rel: string; cached: boolean}[]};

/** Work out every line to voice (provider, voice, cache state) without generating anything. Throws on missing keys or narrator. */
export const prepareVoice = async (sb: Storyboard, langs: Lang[], opts: VoiceOpts = {}): Promise<Job[]> => {
  loadEnv();
  const jobs: Job[] = [];
  for (const lang of langs) {
    const ch = loadChannel();
    const lib = libraryDefault(lang, ch.voices.default, loadLibrary(process.env.VOICE_LIBRARY ?? ch.voices.library));
    if (opts.final && !opts.provider && !sb.voice.provider[lang] && !lib)
      throw new Error(`no narrator picked for ${lang}: set channel.yaml voices.default.${lang} (or the storyboard voice). \`vp audition --lang ${lang}\` plays voices from the platform catalogue`);
    let providerName = opts.provider ?? (opts.final ? sb.voice.provider[lang] ?? lib?.provider ?? 'draft' : 'draft');
    // The free draft voice is the computer's own: macOS `say`, Windows voices (sapi); Linux falls back to espeak-ng.
    if (providerName === 'draft' && !opts.provider && process.platform !== 'darwin') providerName = process.platform === 'win32' ? 'sapi' : 'espeak';
    const p = PROVIDERS[providerName];
    if (!p) throw new Error(`unknown provider ${providerName}. Known: ${Object.keys(PROVIDERS).join(', ')}`);
    const missing = p.keys.filter((k) => !process.env[k]);
    if (missing.length) throw new Error(`${providerName} needs ${missing.join(', ')}: add it in the panel (vp panel) or .env`);
    const fromSb = (opts.provider ?? sb.voice.provider[lang]) === sb.voice.provider[lang] && opts.final ? sb.voice.voice[lang] : undefined;
    const fromLib = lib && providerName === lib.provider ? lib.voice : undefined;
    const voice = opts.voices?.[lang] ?? opts.voice ?? fromSb ?? fromLib ?? (await pickVoice(p, lang));
    if (!voice) throw new Error(`no voice for ${lang} on ${providerName}: pass --voice-${lang} <id> or pick one in the panel`);
    const dir = join(PUBLIC(), 'voice', sb.meta.slug, lang);
    const mfPath = join(dir, 'manifest.json');
    const old: VoiceManifest | null = existsSync(mfPath) ? JSON.parse(readFileSync(mfPath, 'utf8')) : null;
    const model = modelOf(providerName, lang);
    const lines: Job['lines'] = [];
    const base = sb.meta.base ?? 'en';
    const untranslated = lang === base ? [] : sb.scenes.filter((s) => s.narration?.[base] && !s.narration?.[lang]).map((s) => s.id);
    if (untranslated.length) throw new Error(`${lang}: no ${lang} narration in storyboard.json for ${untranslated.length} scenes (${untranslated.slice(0, 5).join(', ')}${untranslated.length > 5 ? ', …' : ''}). The voice would read the ${base} text. Run Localize first (it writes translations into storyboard.json).`);
    for (const s of sb.scenes) {
      const raw = s.narration?.[lang];
      if (!raw) continue;
      const narr = expandNarration(raw, lang, sb.quantities ?? {}, (k) => console.warn(`  ! ${s.id}: quantity "${k}" is not defined`));
      const {text, at} = splitMarkers(narr);
      if (!text) continue;
      const hash = createHash('sha1').update(`${providerName}|${voice}|${model}|${text}|${JSON.stringify(at)}|${p.timestamps === 'estimated' ? process.env.ALIGNER ?? 'auto' : ''}${p.cacheTag ? `|${p.cacheTag(lang)}` : ''}`).digest('hex').slice(0, 12);
      const rel = `voice/${sb.meta.slug}/${lang}/${s.id}.wav`;
      const prev = old?.scenes[s.id] as (SceneVoice & {hash?: string}) | undefined;
      lines.push({s, text, at, hash, rel, cached: !opts.force && prev?.hash === hash && existsSync(join(PUBLIC(), rel))});
    }
    jobs.push({lang, providerName, p, voice, dir, mfPath, old, lines});
  }
  return jobs;
};

export type PaidPlan = {provider: string; gate: string[]; estimate: Estimate; used: number; caps: ReturnType<typeof capsFromEnv>; money: ReturnType<typeof moneyGate>; over: string[]};
/** One entry per paid provider in the jobs: approval gate, cost estimate, credit + money caps. Nothing is spent. Used by runVoice and the batch queue preflight. */
export const paidPlans = (sb: Storyboard, jobs: Job[]): PaidPlan[] =>
  [...new Set(jobs.filter((j) => isPaid(j.providerName)).map((j) => j.providerName))].map((prov) => {
    const pj = jobs.filter((j) => j.providerName === prov);
    const est = estimate(pj.flatMap((j) => j.lines.map((l) => ({lang: j.lang, id: l.s.id, chars: l.text.length, cached: l.cached}))), (lang) => modelOf(prov, lang));
    const caps = capsFromEnv(process.env, loadChannel().budget);
    const used = usedThisMonth(readLedger(), prov);
    const money = moneyGate(prov, est.credits, sb.meta.slug, Object.values(est.byLang).reduce((a, b) => a + b.newChars, 0));
    return {provider: prov, gate: paidGate(sb), estimate: est, used, caps, money, over: [...capCheck(est.credits, used, caps), ...money.why]};
  });

/** Narration speed of a manifest: words / speaking time (first to last word of each scene), as the render measures it. */
export const manifestWpm = (m: VoiceManifest) => {
  let words = 0, secs = 0;
  for (const v of Object.values(m.scenes)) if (v.words.length) { words += v.words.length; secs += v.words[v.words.length - 1].end - v.words[0].start; }
  return secs > 0 ? words / (secs / 60) : undefined;
};

/**
 * The speed gate lives here, not at Render: if the voice speaks faster than the standard's maxWpm, every scene is slowed
 * with ffmpeg atempo (pitch kept) to 3 wpm under the limit, and its word times, markers and duration are scaled to match.
 * Idempotent: a manifest already under the limit is left alone.
 */
export const fitSpeed = (m: VoiceManifest, maxWpm: number | null | undefined) => {
  const wpm = manifestWpm(m);
  if (!maxWpm || !wpm || wpm <= maxWpm) return;
  const tempo = (maxWpm - 3) / wpm; // < 1: slower
  const k = 1 / tempo;
  for (const [id, v] of Object.entries(m.scenes)) {
    const wav = join(PUBLIC(), v.file), tmp = `${wav}.slow.wav`;
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', wav, '-af', `atempo=${tempo.toFixed(4)}`, tmp]);
    renameSync(tmp, wav);
    const sc = (t: number) => +(t * k).toFixed(3);
    v.words = v.words.map((w) => ({...w, start: sc(w.start), end: sc(w.end)}));
    v.markers = Object.fromEntries(Object.entries(v.markers ?? {}).map(([n, t]) => [n, sc(t as number)]));
    v.durationSec = +probeDuration(wav).toFixed(3);
    console.log(`  ${m.lang} ${id}: slowed to ${Math.round(tempo * 100)}%`);
  }
  console.log(`${m.lang}: narration was ${Math.round(wpm)} wpm, over the standard's ${maxWpm}; slowed every scene to about ${maxWpm - 3} wpm`);
};

/**
 * Default is the FREE draft voice. --final uses the storyboard's voice, else the channel's pick (voices.default or its library).
 * Any paid provider must pass the gates in src/engine/gates.ts: script + draft approved for this exact narration,
 * no [VERIFY], cost estimate shown and --confirm given, the per-run and monthly credit caps, and the money caps (budget.spend).
 */
export const runVoice = async (sb: Storyboard, langs: Lang[], opts: VoiceOpts = {}) => {
  const jobs = await prepareVoice(sb, langs, opts);
  // ---- gates for paid providers ----
  for (const p of paidPlans(sb, jobs)) {
    if (p.gate.length) throw new Error(`${p.provider} is a paid voice; not running:\n  - ${p.gate.join('\n  - ')}\nUse the free draft voice meanwhile: vp voice ${opts.file ?? '<storyboard>'}`);
    console.log(fmtEstimate(p.estimate, p.provider, p.used, p.caps));
    console.log(p.money.line);
    if (p.over.length) throw new Error(`not running:\n  - ${p.over.join('\n  - ')}`);
    if (p.estimate.credits > 0 && !opts.confirm) {
      console.log('Dry run: nothing generated. Add --confirm to spend these credits.');
      return {dryRun: true, estimate: p.estimate};
    }
  }

  // ---- synthesis ----
  for (const j of jobs) {
    const {lang, providerName, p, voice, dir, mfPath, old} = j;
    mkdirSync(dir, {recursive: true});
    const manifest: VoiceManifest = {lang, provider: providerName, voice, createdAt: new Date().toISOString(), scenes: {}};
    for (const {s, text, at, hash, rel, cached} of j.lines) {
      if (cached) {
        manifest.scenes[s.id] = old!.scenes[s.id];
        console.log(`  ${lang} ${s.id}: cached`);
        continue;
      }
      const tokens = tokenize(text);
      const tmpDir = mkdtempSync(join(tmpdir(), 'voice-'));
      try {
        const wav = join(PUBLIC(), rel);
        let out = await p.synth({text, lang, voice, tokens, outWav: wav, tmpDir});
        if (isPaid(providerName)) {
          const model = modelOf(providerName, lang);
          logLedger({at: new Date().toISOString(), provider: providerName, slug: sb.meta.slug, lang, scene: s.id, voice, model, chars: text.length, credits: Math.ceil(text.length * creditRate(model)), kind: 'voice'});
        }
        if (out.timing === 'estimated') out = align(wav, text, lang, tokens, probeDuration(wav), tmpDir) ?? out;
        const words = tokens.map((t, i) => ({text: t.text, start: +out.times[i].t0.toFixed(3), end: +out.times[i].t1.toFixed(3)}));
        const bad = words.filter((w) => !Number.isFinite(w.start));
        if (bad.length) console.warn(`  ! ${s.id}: ${bad.length} words without timing`);
        const markers = Object.fromEntries(Object.entries(at).map(([k, off]) => {
          const i = tokens.findIndex((t) => t.end > off);
          return [k, i < 0 ? words[words.length - 1]?.end ?? 0 : words[i].start];
        }));
        const entry = {file: rel, durationSec: +probeDuration(join(PUBLIC(), rel)).toFixed(3), words, markers, timing: out.timing, hash};
        manifest.scenes[s.id] = entry;
        console.log(`  ${lang} ${s.id}: ${entry.durationSec}s, ${words.length} words, markers ${Object.keys(markers).join(',') || '-'} [${out.timing}]`);
      } finally {
        rmSync(tmpDir, {recursive: true, force: true});
      }
      writeFileSync(mfPath, JSON.stringify(manifest, null, 2)); // keep progress if a later line fails
    }
    fitSpeed(manifest, loadChannel().standard.pace.maxWpm);
    writeFileSync(mfPath, JSON.stringify(manifest, null, 2));
    console.log(`${lang}: ${providerName}/${voice} -> ${mfPath}`);
  }
  return {dryRun: false};
};

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  const file = args[0] && !args[0].startsWith('--') ? storyboardPath(args[0]) : undefined;
  const get = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
  if (!file) { console.error('usage: vp voice <video> [--lang en,te] [--final [--confirm]] [--provider draft|espeak|elevenlabs|...] [--force]'); process.exit(2); }
  // Voice first: the beat sheet seeds (or, when newer, re-syncs) the storyboard's scenes and narration.
  const beats = join(dirname(file), 'beats.md');
  if (existsSync(beats) && (!existsSync(file) || statSync(beats).mtimeMs > statSync(file).mtimeMs)) {
    const ch = loadChannel();
    const prev = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
    const slug = basename(dirname(file));
    const rows = parseBeats(readFileSync(beats, 'utf8'));
    // A beat sheet with no scene table (notes only) never replaces the storyboard.
    const r = rows.length ? seedStoryboard(rows, prev, {slug, title: slug.replace(/-/g, ' '), base: ch.baseLanguage, langs: [ch.baseLanguage]}) : null;
    if (!rows.length && !prev) console.error(`${beats} has no scene table (| scene-id | narration | ...): nothing to voice`);
    if (r && (!prev || r.added.length || r.removed.length || r.changed.length)) {
      writeFileSync(file, JSON.stringify(r.sb, null, 2) + '\n');
      console.log(`storyboard ${prev ? 'synced' : 'seeded'} from beats.md: ${r.sb.scenes.length} scenes${r.added.length ? `, ${r.added.length} new` : ''}${r.changed.length ? `, ${r.changed.length} lines changed` : ''}${r.removed.length ? `, ${r.removed.length} removed` : ''}`);
    }
  }
  const sb = Storyboard.parse(JSON.parse(readFileSync(file, 'utf8')));
  const langs = (get('lang')?.split(',') ?? sb.meta.langs) as Lang[];
  const voices = Object.fromEntries(loadChannel().languages.map((l) => [l, get(`voice-${l}`)]).filter(([, v]) => v)) as Record<string, string>;
  try {
    await runVoice(sb, langs, {provider: get('provider'), voice: get('voice'), voices, force: args.includes('--force'), final: args.includes('--final'), confirm: args.includes('--confirm'), file});
  } catch (e) {
    console.error(`\n${(e as Error).message}`);
    process.exit(1);
  }
}
