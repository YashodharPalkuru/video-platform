/**
 * Finding the narrator without spending credits (run inside a channel folder).
 *   vp voices list [--lang en] [--json]                      the platform catalogue and the channel's own voices
 *   vp voices find "<what the script needs>" [--lang en] [--gender male|female] [--accent indian] [--n 12] [--json]
 *                                                            search the ElevenLabs voice library
 *   vp voices preview <voice_id> [--out voice/samples/x.mp3] the voice's own sample, kept on this computer
 *
 * Listing and searching the library and playing a voice's own preview cost no ElevenLabs credits. Previews are
 * downloaded once into ~/.cache/video-platform/voice-previews and reused. Hearing the script itself in a voice is
 * `vp explainer sample` (a few paid characters), only when the owner asks for it.
 */
import {copyFileSync, existsSync, mkdirSync, statSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {elevenPlan, loadCatalogue, loadLibrary, type LibraryVoice} from '../src/engine/voice-library';
import {loadChannel} from './channel';

const [cmd, ...rest] = process.argv.slice(2);
const arg = (k: string) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
const flag = (k: string) => rest.includes(`--${k}`);
const die = (m: string): never => { console.error(`vp voices: ${m}`); process.exit(1); };
const API = process.env.ELEVENLABS_API_BASE ?? 'https://api.elevenlabs.io';
const CACHE = process.env.VP_VOICE_PREVIEWS ?? join(homedir(), '.cache', 'video-platform', 'voice-previews');
const key = () => process.env.ELEVENLABS_API_KEY ?? die('no ELEVENLABS_API_KEY: add it in the studio (Setup, Keys) or the channel .env');
const get = async (path: string) => {
  const r = await fetch(`${API}${path}`, {headers: {'xi-api-key': key()}});
  if (!r.ok) die(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json() as Promise<any>;
};
const ID = /^[A-Za-z0-9]{10,40}$/;
const cached = (id: string) => join(CACHE, `${id}.mp3`);

/** The voice's own preview mp3 (free), downloaded once. */
async function preview(id: string, url?: string): Promise<string> {
  if (!ID.test(id)) throw new Error(`not a voice id: ${id}`);
  const file = cached(id);
  if (existsSync(file) && statSync(file).size > 1000) return file;
  if (!url) {
    const v = await fetch(`${API}/v1/voices/${id}`, {headers: {'xi-api-key': key()}});
    url = v.ok ? (await v.json() as any).preview_url : undefined;
    if (!url && !FREE()) {
      const sv = await fetch(`${API}/v1/shared-voices?page_size=5&search=${encodeURIComponent(id)}`, {headers: {'xi-api-key': key()}});
      if (sv.ok) url = ((await sv.json() as any).voices ?? []).find((x: any) => x.voice_id === id)?.preview_url;
    }
  }
  if (!url) throw new Error(`no preview for ${id}`);
  const a = await fetch(url);
  if (!a.ok) throw new Error(`preview download ${a.status}`);
  mkdirSync(CACHE, {recursive: true});
  writeFileSync(file, Buffer.from(await a.arrayBuffer()));
  return file;
}

/** ElevenLabs' premade voices: they work on every plan, the free one included. */
async function premade(): Promise<Found[]> {
  const vs: any[] = (await get('/v2/voices?category=premade&page_size=100')).voices ?? [];
  return vs.map((v) => {
    const l = v.labels ?? {};
    return {name: v.name, voice_id: v.voice_id, from: 'premade', url: v.preview_url,
      about: [l.gender, l.age?.replace('_', ' '), l.accent, l.use_case?.replace('_', ' '), l.descriptive ?? l.description].filter(Boolean).join(' · ')};
  });
}
const FREE = () => elevenPlan() === 'free';

type Found = {name: string; voice_id: string; about: string; preview?: string; from: string; url?: string};
const line = (v: Found) => `${v.name}  ${v.voice_id}  ${v.about}${v.preview ? `  (preview ${v.preview})` : ''}  [${v.from}]`;
const print = (list: Found[]) => {
  list = list.map(({url: _u, ...v}) => v);
  if (FREE()) console.log(flag('json') ? '' : 'Free ElevenLabs plan: premade voices only (library voices need a paid plan).');
  if (flag('json')) console.log(JSON.stringify(list, null, 1)); else for (const v of list) console.log(line(v));
};

switch (cmd) {
  case 'list': {
    const lang = arg('lang');
    let channelLib = null;
    try { channelLib = loadLibrary(process.env.VOICE_LIBRARY ?? loadChannel().voices?.library); } catch { /* outside a channel */ }
    const out: Found[] = [];
    const add = (lib: typeof channelLib, from: string) => {
      for (const [l, vs] of Object.entries(lib?.voices ?? {})) if (!lang || l === lang) for (const v of vs as LibraryVoice[])
        if (!out.some((o) => o.voice_id === v.voice_id)) out.push({name: v.name, voice_id: v.voice_id, about: [l, v.tagline, v.note].filter(Boolean).join(' · '), from});
    };
    add(channelLib, 'channel');
    if (!FREE()) add(loadCatalogue(), 'catalogue');
    else if (process.env.ELEVENLABS_API_KEY) out.push(...(await premade()));
    if (process.env.ELEVENLABS_API_KEY) for (const v of out) try { v.preview = await preview(v.voice_id, v.url); } catch { /* listed without one */ }
    print(out);
    break;
  }
  case 'find': {
    const q = rest.find((x, i) => !x.startsWith('--') && !rest[i - 1]?.startsWith('--')) ?? '';
    const n = Math.min(30, Math.max(1, Number(arg('n') ?? 12)));
    if (FREE()) {
      // Free plan: rank the premade voices by the words of the ask (gender and accent are filters).
      const words = q.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2);
      const all = (await premade()).filter((v) => (!arg('gender') || v.about.startsWith(arg('gender')!)) && (!arg('accent') || v.about.includes(arg('accent')!)));
      const score = (v: Found) => words.filter((w) => `${v.name} ${v.about}`.toLowerCase().includes(w)).length;
      const out = all.sort((a, b) => score(b) - score(a)).slice(0, n);
      for (const v of out) try { v.preview = await preview(v.voice_id, v.url); } catch { /* skip */ }
      if (!out.length) die(`no premade voice matches (${arg('gender') ?? ''} ${arg('accent') ?? ''}); the free plan has premade voices only`);
      print(out);
      break;
    }
    const p = new URLSearchParams({page_size: String(n), language: arg('lang') ?? 'en'});
    if (q) p.set('search', q);
    for (const k of ['gender', 'accent', 'age']) if (arg(k)) p.set(k, arg(k)!);
    let vs: any[] = (await get(`/v1/shared-voices?${p}`)).voices ?? [];
    if (!vs.length && q) { p.delete('search'); p.set('use_cases', 'narrative_story'); vs = (await get(`/v1/shared-voices?${p}`)).voices ?? []; }
    const out: Found[] = [];
    for (const v of vs) {
      const f: Found = {name: v.name, voice_id: v.voice_id, from: 'library',
        about: [v.gender, v.age?.replace('_', ' '), v.accent, v.use_case?.replace('_', ' '), v.descriptive, (v.description ?? '').replace(/\s+/g, ' ').slice(0, 140)].filter(Boolean).join(' · ')};
      try { f.preview = await preview(v.voice_id, v.preview_url); } catch { /* skip the sample */ }
      out.push(f);
    }
    if (!out.length) die(`nothing found for "${q}" (${p})`);
    print(out);
    break;
  }
  case 'preview': {
    const id = rest.find((x) => ID.test(x)) ?? die('vp voices preview <voice_id> [--out file.mp3]');
    const file = await preview(id).catch((e) => die(e.message));
    const out = arg('out');
    if (out) { mkdirSync(dirname(resolve(out)), {recursive: true}); copyFileSync(file, resolve(out)); }
    console.log(`ok ${out ?? file}`);
    break;
  }
  default:
    console.log('vp voices list [--lang en] | find "<what the script needs>" [--lang en] [--gender] [--accent] [--n 12] | preview <voice_id> [--out file.mp3]');
    if (cmd) process.exit(2);
}
