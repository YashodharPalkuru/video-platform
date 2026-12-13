import {MARKER_RE, Scene, Storyboard, TimeRef, Lang, stripMarkers, defaultGround} from '../schema/storyboard';
import type {SceneVoice, VoiceManifest} from './voice-types';
import {attachStage} from './stage';
import {expandNarration, expandText, Q_PROP_RE} from './quantities';

export type PlannedScene = {
  id: string;
  component: string;
  from: number; // absolute start frame
  durationInFrames: number;
  audio: {src: string; startFrame: number} | null;
  /** Marker name -> frame within the scene. */
  markers: Record<string, number>;
  words: {text: string; from: number; to: number}[]; // frames within scene
  props: Record<string, unknown>; // resolved: text substituted, times in frames
  motion: Scene['motion'];
  timing: SceneVoice['timing'] | 'fixed' | 'no-voice';
  /** Sound effects, frames within the scene. */
  sfx: {sound: string; frame: number; gain?: number}[];
  /** Music bed mode for this scene. */
  music: 'on' | 'open' | 'off';
  /** The scene's ground (scene.ground, else meta.ground, see defaultGround). */
  ground: string;
};

export type Plan = {lang: Lang; fps: number; durationInFrames: number; scenes: PlannedScene[]; warnings: string[]};

const WPS: Record<string, number> = {en: 2.6, hi: 2.2, te: 1.9}; // fallback speaking rate, words/sec

/** Fallback when there is no voice yet: spread words evenly at a typical rate. Lets stills render before TTS. */
export const estimateVoice = (narration: string, lang: string): Omit<SceneVoice, 'file'> => {
  const markers: Record<string, number> = {};
  const words: SceneVoice['words'] = [];
  const rate = WPS[lang] ?? 2.4;
  let t = 0;
  let pending: string[] = [];
  for (const tok of narration.split(/\s+/).filter(Boolean)) {
    const parts = tok.split(MARKER_RE); // ['', name, 'word'] when a marker prefixes a word
    const word = parts.filter((_, i) => i % 2 === 0).join('');
    for (let i = 1; i < parts.length; i += 2) pending.push(parts[i]);
    if (!word) continue;
    for (const m of pending) markers[m] = t;
    pending = [];
    const d = Math.max(0.18, word.length / (rate * 5.2));
    words.push({text: word, start: t, end: t + d});
    t += d + 0.06;
  }
  for (const m of pending) markers[m] = t;
  return {durationSec: t, words, markers, timing: 'estimated'};
};

/** Resolve a TimeRef to a frame within the scene. */
export const resolveTime = (ref: TimeRef, ctx: {fps: number; markers: Record<string, number>; duration: number; sceneId: string; warn: (s: string) => void}): number => {
  if (typeof ref === 'number') return Math.round(ref * ctx.fps);
  const m = /^(@([a-z0-9_-]+)|end)([+-]\d+(?:\.\d+)?)?$/i.exec(ref);
  if (!m) {
    ctx.warn(`${ctx.sceneId}: bad time "${ref}"`);
    return 0;
  }
  const off = m[3] ? Math.round(parseFloat(m[3]) * ctx.fps) : 0;
  if (m[1] === 'end') return Math.max(0, ctx.duration + off);
  const base = ctx.markers[m[2]];
  if (base === undefined) {
    ctx.warn(`${ctx.sceneId}: marker "@${m[2]}" not found in narration`);
    return 0;
  }
  return Math.max(0, base + off);
};

const isTimeKey = (k: string) => k === 'at' || /At$/.test(k);

const resolveProps = (value: unknown, key: string, ctx: Parameters<typeof resolveTime>[1] & {text: (k: string) => string; q: (s: string) => string}): unknown => {
  if (Array.isArray(value)) return value.map((v) => resolveProps(v, key, ctx));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveProps(v, k, ctx)]));
  }
  if (typeof value === 'string' && value.startsWith('$text.')) return ctx.text(value.slice(6));
  if (typeof value === 'string' && Q_PROP_RE.test(value)) return ctx.q(value);
  if (isTimeKey(key) && (typeof value === 'number' || typeof value === 'string')) return resolveTime(value as TimeRef, ctx);
  return value;
};

/** Text in `lang`, else the base language (default en), else ''. */
export const pick = (l: Record<string, string | undefined> | undefined, lang: Lang, base = 'en') => (l ? (l[lang] ?? l[base] ?? '') : '');

/** Turn storyboard + voice manifest into frame-exact scene timings. Pure: used by Remotion and by node scripts. */
export const buildPlan = (sb: Storyboard, lang: Lang, manifest: VoiceManifest | null): Plan => {
  const fps = sb.meta.fps;
  const base = sb.meta.base ?? 'en';
  const sameText = sb.meta.screenText === 'base' && lang !== base;
  const warnings: string[] = [];
  let cursor = 0;
  const qs = sb.quantities ?? {};
  const scenes: PlannedScene[] = sb.scenes.map((s) => {
    const missingQ = (k: string) => warnings.push(`${s.id}: quantity "${k}" is not defined`);
    const narr = expandNarration(pick(s.narration, lang, base), lang, qs, missingQ);
    if (s.narration && lang !== base && !s.narration[lang]) warnings.push(`${s.id}: no ${lang} narration, using ${base}`);
    let voice: Omit<SceneVoice, 'file'> & {file?: string} | null = null;
    if (narr && stripMarkers(narr)) voice = manifest?.scenes[s.id] ?? estimateVoice(narr, lang);
    if (narr && !manifest?.scenes[s.id]) warnings.push(`${s.id}: no voice for ${lang}, timing estimated`);

    const d = s.duration;
    const pre = Math.round(d.padBefore * fps);
    const voiceFrames = voice ? Math.ceil(voice.durationSec * fps) : 0;
    const total = d.fixed ? Math.round(d.fixed * fps) : Math.max(Math.round(d.min * fps), voice ? pre + voiceFrames + Math.round(d.padAfter * fps) : 0);
    if (d.fixed && voice && pre + voiceFrames > total) warnings.push(`${s.id}: voice (${voice.durationSec.toFixed(1)}s) longer than fixed duration`);

    const markers = Object.fromEntries(Object.entries(voice?.markers ?? {}).map(([k, v]) => [k, pre + Math.round(v * fps)]));
    const words = (voice?.words ?? []).map((w) => ({text: w.text, from: pre + Math.round(w.start * fps), to: pre + Math.round(w.end * fps)}));
    const ctx = {
      fps,
      markers,
      duration: total,
      sceneId: s.id,
      warn: (x: string) => warnings.push(x),
      text: (k: string) => {
        const t = s.text[k];
        if (!t) {
          warnings.push(`${s.id}: $text.${k} is not defined`);
          return `?${k}`;
        }
        // Same picture in every language (meta.screenText 'base'): the base words, with quantities in the base system.
        if (sameText) return expandText(pick(t, base, base), base, qs, missingQ);
        if (lang !== base && !t[lang]) warnings.push(`${s.id}: no ${lang} for text.${k}, using ${base}`);
        return expandText(pick(t, lang, base), lang, qs, missingQ);
      },
      q: (v: string) => expandText(v, lang, qs, missingQ),
    };
    const props = resolveProps(s.props, '', ctx) as Record<string, unknown>;
    const planned: PlannedScene = {
      id: s.id,
      component: s.component,
      from: cursor,
      durationInFrames: total,
      audio: voice?.file ? {src: voice.file, startFrame: pre} : null,
      markers,
      words,
      props,
      motion: s.motion,
      timing: d.fixed ? 'fixed' : voice ? voice.timing : 'no-voice',
      sfx: (s.sfx ?? []).map((x) => ({sound: x.sound, frame: Math.min(total - 1, resolveTime(x.at, ctx)), ...(x.gain != null ? {gain: x.gain} : {})})),
      music: s.music ?? 'on',
      ground: s.ground ?? defaultGround(sb.meta),
    };
    cursor += total;
    return planned;
  });
  // Meaning-driven motion: scenes with acts get the whole run as props.stage (engine/stage.ts).
  attachStage(scenes, sb, fps);
  return {lang, fps, durationInFrames: cursor, scenes, warnings};
};
