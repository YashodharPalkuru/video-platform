/**
 * Local control panel: pick a TTS vendor + voice per language, add missing API keys, A/B test samples,
 * and run voice / stills / render. Binds to 127.0.0.1 only. Keys are written to .env and never sent back.
 *   vp panel   ->  http://localhost:4317
 */
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {createServer, IncomingMessage, ServerResponse} from 'node:http';
import {tmpdir} from 'node:os';
import {extname, join, normalize, resolve} from 'node:path';
import {isInside} from '../src/host/os';
import {loadEnv, setEnvKey} from './env';
import {OUT, PUBLIC, loadChannel} from './channel';
import {fileURLToPath} from 'node:url';
import {PROVIDERS} from './voice';
import {probeDuration, tokenize} from './voice/common';
import {splitMarkers} from './voice';
import {expandNarration} from '../src/engine/quantities';
import {align} from './align';
import {auditionCheck, capCheck, capsFromEnv, creditRate, isPaid, usedThisMonth} from '../src/engine/gates';
import {logLedger, moneyGate, readLedger} from './ledger';
import {elevenModel} from './voice/elevenlabs';

loadEnv();
const PORT = Number(process.env.PANEL_PORT ?? 4317);
const ROOT = process.cwd();
const ALLOWED_KEYS = new Set(Object.values(PROVIDERS).flatMap((p) => [...p.keys, ...Object.keys(p.settings ?? {})]));
const SECRET_KEYS = new Set(Object.values(PROVIDERS).flatMap((p) => p.keys));

type Job = {id: number; step: string; running: boolean; code: number | null; log: string[]; started: string};
let job: Job | null = null;
let jobSeq = 0;

const send = (res: ServerResponse, code: number, body: unknown, type = 'application/json') => {
  res.writeHead(code, {'content-type': type, 'cache-control': 'no-store'});
  res.end(type === 'application/json' ? JSON.stringify(body) : (body as string));
};
const body = async (req: IncomingMessage) => {
  let s = '';
  for await (const c of req) { s += c; if (s.length > 1e6) throw new Error('body too large'); }
  return s ? JSON.parse(s) : {};
};
const VIDEOS = () => loadChannel().paths.videos;
const storyboardFiles = () => (existsSync(VIDEOS()) ? readdirSync(VIDEOS()).filter((d) => existsSync(join(VIDEOS(), d, 'storyboard.json'))).map((d) => `${VIDEOS()}/${d}/storyboard.json`) : []);
const safeStoryboard = (f: string) => { if (!storyboardFiles().includes(f)) throw new Error('unknown storyboard'); return f; };

const providerState = () =>
  Object.values(PROVIDERS).map((p) => ({
    name: p.name,
    label: p.label,
    timestamps: p.timestamps,
    keys: p.keys.map((k) => ({name: k, set: !!process.env[k]})),
    settings: Object.entries(p.settings ?? {}).map(([k, d]) => ({name: k, value: process.env[k] ?? d})),
  }));

const outputs = (file: string) => {
  const sb = JSON.parse(readFileSync(file, 'utf8'));
  const slug = sb.meta.slug as string;
  const res: Record<string, {sheet?: string; mp4?: string; srt?: string; audio: {scene: string; url: string; timing: string; dur: number}[]}> = {};
  for (const lang of sb.meta.langs ?? ['en']) {
    const d = `${OUT()}/${slug}/${lang}`;
    const mf = `${PUBLIC()}/voice/${slug}/${lang}/manifest.json`;
    const m = existsSync(mf) ? JSON.parse(readFileSync(mf, 'utf8')) : null;
    res[lang] = {
      sheet: existsSync(`${d}/contact-sheet.png`) ? `/files/${d}/contact-sheet.png?t=${statSync(`${d}/contact-sheet.png`).mtimeMs}` : undefined,
      mp4: existsSync(`${d}/${slug}-${lang}.mp4`) ? `/files/${d}/${slug}-${lang}.mp4?t=${statSync(`${d}/${slug}-${lang}.mp4`).mtimeMs}` : undefined,
      srt: existsSync(`${d}/${slug}-${lang}.srt`) ? `/files/${d}/${slug}-${lang}.srt` : undefined,
      audio: m ? Object.entries(m.scenes).map(([id, s]: [string, any]) => ({scene: id, url: `/files/${PUBLIC()}/${s.file}?h=${s.hash}`, timing: s.timing, dur: s.durationSec})) : [],
    };
    if (m) (res[lang] as any).voice = `${m.provider} / ${m.voice}`;
  }
  return res;
};

const MIME: Record<string, string> = {'.png': 'image/png', '.mp4': 'video/mp4', '.wav': 'audio/wav', '.srt': 'text/plain; charset=utf-8', '.json': 'application/json'};
const serveFile = (res: ServerResponse, rel: string) => {
  const p = resolve(ROOT, normalize(decodeURIComponent(rel)));
  if (!(isInside(resolve(ROOT, OUT()), p) || isInside(resolve(ROOT, PUBLIC()), p)) || !existsSync(p)) return send(res, 404, {error: 'not found'});
  res.writeHead(200, {'content-type': MIME[extname(p)] ?? 'application/octet-stream', 'content-length': statSync(p).size});
  createReadStream(p).pipe(res);
};

const runJob = (step: string, args: string[]) => {
  if (job?.running) throw new Error(`"${job.step}" is still running`);
  const j: Job = {id: ++jobSeq, step, running: true, code: null, log: [], started: new Date().toISOString()};
  job = j;
  const child = spawn(process.execPath, [fileURLToPath(new URL('./vp.mjs', import.meta.url)), step, ...args], {cwd: ROOT, env: process.env});
  const add = (b: Buffer) => {
    for (const line of b.toString().split(/\r?\n/)) {
      if (!line.trim() || /Memory reported|docker run|lower amount|differing memory/.test(line)) continue;
      j.log.push(line);
    }
    if (j.log.length > 400) j.log.splice(0, j.log.length - 400);
  };
  child.stdout.on('data', add);
  child.stderr.on('data', add);
  child.on('close', (code) => { j.running = false; j.code = code; j.log.push(code === 0 ? `✓ ${step} finished` : `✗ ${step} failed (exit ${code})`); });
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x');
    const path = url.pathname;
    if (req.method === 'GET' && path === '/') return send(res, 200, readFileSync(new URL('./panel.html', import.meta.url), 'utf8'), 'text/html; charset=utf-8');
    if (req.method === 'GET' && path.startsWith('/files/')) return serveFile(res, path.slice(7));
    if (req.method === 'GET' && path === '/api/state') return send(res, 200, {channel: {name: loadChannel().name, languages: loadChannel().languages}, storyboards: storyboardFiles(), providers: providerState(), job});
    if (req.method === 'GET' && path === '/api/storyboard') {
      const f = safeStoryboard(url.searchParams.get('file') ?? '');
      const sb = JSON.parse(readFileSync(f, 'utf8'));
      const first = sb.scenes.find((s: any) => s.narration);
      const samples = Object.fromEntries((sb.meta.langs ?? ['en']).map((l: string) => [l, splitMarkers(expandNarration(first?.narration?.[l] ?? first?.narration?.[sb.meta.base ?? 'en'] ?? 'Hello', l, sb.quantities ?? {})).text]));
      return send(res, 200, {title: sb.meta.title?.[sb.meta.base ?? 'en'], slug: sb.meta.slug, langs: sb.meta.langs ?? ['en'], voice: sb.voice ?? {provider: {}, voice: {}}, samples, outputs: outputs(f)});
    }
    if (req.method === 'GET' && path === '/api/voices') {
      const p = PROVIDERS[url.searchParams.get('provider') ?? ''];
      if (!p) return send(res, 400, {error: 'unknown provider'});
      const missing = p.keys.filter((k) => !process.env[k]);
      if (missing.length) return send(res, 200, {missingKeys: missing, voices: []});
      return send(res, 200, {voices: await p.listVoices(url.searchParams.get('lang') ?? 'en')});
    }
    if (req.method === 'POST' && path === '/api/key') {
      const {name, value} = await body(req);
      if (!ALLOWED_KEYS.has(name)) return send(res, 400, {error: 'not a known provider key'});
      if (typeof value !== 'string' || !value.trim()) return send(res, 400, {error: 'empty value'});
      setEnvKey(name, value);
      return send(res, 200, {ok: true, name, set: true, secret: SECRET_KEYS.has(name)});
    }
    if (req.method === 'POST' && path === '/api/voice-config') {
      const {file, lang, provider, voice} = await body(req);
      const f = safeStoryboard(file);
      if (!PROVIDERS[provider]) return send(res, 400, {error: 'unknown provider'});
      const sb = JSON.parse(readFileSync(f, 'utf8'));
      sb.voice ??= {provider: {}, voice: {}};
      sb.voice.provider[lang] = provider;
      sb.voice.voice[lang] = voice;
      writeFileSync(f, JSON.stringify(sb, null, 2) + '\n');
      return send(res, 200, {ok: true, voice: sb.voice});
    }
    if (req.method === 'POST' && path === '/api/sample') {
      const {provider, voice, lang, text} = await body(req);
      const p = PROVIDERS[provider];
      if (!p) return send(res, 400, {error: 'unknown provider'});
      const missing = p.keys.filter((k) => !process.env[k]);
      if (missing.length) return send(res, 200, {missingKeys: missing});
      const clean = String(text).slice(0, 600);
      const model = provider === 'elevenlabs' ? elevenModel(lang) : '';
      const id = createHash('sha1').update(`${provider}|${voice}|${model}|${lang}|${clean}`).digest('hex').slice(0, 10);
      mkdirSync('out/samples', {recursive: true});
      const out = `out/samples/${provider}-${lang}-${id}.wav`;
      if (isPaid(provider) && !existsSync(out)) {
        // Paid samples are auditions: 200 characters max, monthly cap, logged to the ledger. Cached samples are free.
        const caps = capsFromEnv(process.env, loadChannel().budget);
        const credits = Math.ceil(clean.length * creditRate(model));
        const why = [...auditionCheck(clean, caps.auditionChars), ...capCheck(credits, usedThisMonth(readLedger(), provider), caps), ...moneyGate(provider, credits, 'panel-sample', clean.length).why];
        if (why.length) return send(res, 400, {error: why.join('; ')});
        logLedger({at: new Date().toISOString(), provider, slug: 'panel-sample', lang, scene: id, voice, model, chars: clean.length, credits, kind: 'audition'});
      }
      const tokens = tokenize(clean);
      const tmp = mkdtempSync(join(tmpdir(), 'sample-'));
      const t0 = Date.now();
      try {
        let r = await p.synth({text: clean, lang, voice, tokens, outWav: out, tmpDir: tmp});
        if (r.timing === 'estimated') r = align(out, clean, lang, tokens, probeDuration(out), tmp) ?? r;
        return send(res, 200, {url: `/files/${out}?t=${Date.now()}`, durationSec: +probeDuration(out).toFixed(2), timing: r.timing, ms: Date.now() - t0, chars: clean.length,
          words: tokens.map((t, i) => ({w: t.text, s: +r.times[i].t0.toFixed(2)}))});
      } finally {
        rmSync(tmp, {recursive: true, force: true});
      }
    }
    if (req.method === 'POST' && path === '/api/run') {
      const {file, step, langs, force, approve} = await body(req);
      const f = safeStoryboard(file);
      if (!['validate', 'voice', 'stills', 'render', 'make'].includes(step)) return send(res, 400, {error: 'unknown step'});
      const args = [f];
      if (Array.isArray(langs) && langs.length) args.push('--lang', langs.filter((l: string) => /^[a-z]{2}$/.test(l)).join(','));
      if (force && step === 'voice') args.push('--force');
      if (approve && step === 'make') args.push('--approve');
      runJob(step, args);
      return send(res, 200, {ok: true, job});
    }
    if (req.method === 'GET' && path === '/api/job') return send(res, 200, {job});
    send(res, 404, {error: 'not found'});
  } catch (e) {
    send(res, 500, {error: (e as Error).message});
  }
});
server.listen(PORT, '127.0.0.1', () => console.log(`Panel: http://localhost:${PORT}`));
