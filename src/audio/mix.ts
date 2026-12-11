// Mix rules: levels, music ducking under the voice, SFX placement. Pure (no React), so Node tests cover it.
// Levels are dB relative to the stems: voice ~-16 LUFS, beds -16 LUFS, SFX peak -1 dBFS. Master to -14 LUFS / -1 dBTP after render.
import type {Plan} from '../engine/plan';
import type {Storyboard} from '../schema/storyboard';

export const LEVELS = {
  /** YouTube normalises playback to about -14 LUFS and only turns loud uploads down; -1 dBTP leaves room for AAC/Opus. */
  master: {lufs: -14, truePeak: -1, lra: 11},
  voiceStemLufs: -16,
  music: {
    under: -18, // dB while someone is talking
    open: -8, // dB with no voice
    attack: 180, // ms the duck starts before the first word
    release: 500, // ms the bed takes to come back after the last word
    hold: 700, // ms: pauses shorter than this stay ducked (no pumping between sentences)
    fadeIn: 1200, fadeOut: 2500, // ms at the ends of the video
    muteRamp: 300, // ms to fade in/out of a scene with music 'off'
  },
  /** Default SFX gain in dB when neither the storyboard nor channel.yaml sets one. */
  sfx: -14,
} as const;

/** channel.yaml `sounds`: id -> file (under publicDir) or {file, gain}. */
export type SoundMap = Record<string, string | {file: string; gain?: number}>;

export const dbToGain = (db: number) => (db <= -90 ? 0 : Math.pow(10, db / 20));
/** Sound id -> {file, gain}. Unknown ids are used as a path under public/ or an https URL. */
export const resolveSound = (s: string, sounds: SoundMap = {}): {src: string; gain?: number} => {
  const v = sounds[s];
  return v == null ? {src: s} : typeof v === 'string' ? {src: v} : {src: v.file, gain: v.gain};
};
/** A sound ref is fine if the channel maps it, or it looks like a file/URL. */
export const isSoundRef = (s: string, sounds: SoundMap = {}) => s in sounds || /^https:\/\//.test(s) || /\.(wav|mp3|m4a|aac|ogg|flac)$/i.test(s);

export type SfxCue = {src: string; frame: number; volume: number; sound: string; scene: string};
export type MusicTrack = {src: string; volume: Float32Array};
export type AudioPlan = {sfx: SfxCue[]; music?: MusicTrack; voice: Array<[number, number]>};

/** Absolute frames where narration is audible (word timings: real or estimated). */
export function voiceSpans(plan: Plan): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (const s of plan.scenes) for (const w of s.words) spans.push([s.from + w.from, s.from + w.to]);
  return spans.sort((a, b) => a[0] - b[0]);
}

/** Merge spans whose gap is at most `gap` frames. */
export function mergeSpans(spans: Array<[number, number]>, gap: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const [a, b] of spans) {
    const last = out[out.length - 1];
    if (last && a - last[1] <= gap) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}

/** Per-frame music gain (linear): ducks under the voice, follows per-scene on/open/off, fades at the ends. */
export function musicCurve(sb: Storyboard, plan: Plan): Float32Array {
  const m = sb.music!; const L = LEVELS.music; const fps = plan.fps;
  const f = (ms: number) => Math.max(1, Math.round((ms / 1000) * fps));
  const under = m.under ?? L.under, open = m.open ?? L.open, duck = m.duck ?? true;
  const n = plan.durationInFrames, att = f(L.attack), rel = f(L.release);
  const d = new Float32Array(n); // 0 = open, 1 = fully ducked
  if (duck) for (const [a, b] of mergeSpans(voiceSpans(plan), f(L.hold))) {
    for (let i = Math.max(0, a - att); i < Math.min(n, b + rel); i++) {
      const v = i < a ? (i - (a - att)) / att : i <= b ? 1 : 1 - (i - b) / rel;
      if (v > d[i]) d[i] = v;
    }
  }
  const target = new Float32Array(n); // dB
  for (const s of plan.scenes) {
    for (let i = s.from; i < Math.min(n, s.from + s.durationInFrames); i++) target[i] = s.music === 'off' ? -90 : s.music === 'open' ? open : open + (under - open) * d[i];
  }
  // Slew-limit only big jumps (scene mute / unmute) so they ramp instead of click.
  const maxStep = 60 / f(L.muteRamp);
  const out = new Float32Array(n);
  let prev = target[0];
  for (let i = 0; i < n; i++) {
    const t = target[i];
    prev = Math.abs(t - prev) > maxStep ? prev + Math.sign(t - prev) * maxStep : t;
    const fade = Math.min(1, i / f(m.fadeIn ?? L.fadeIn), (n - 1 - i) / f(m.fadeOut ?? L.fadeOut));
    out[i] = dbToGain(prev) * Math.max(0, fade);
  }
  return out;
}

/** Resolve the storyboard's `music` and per-scene `sfx` into frame-exact cues. */
export function buildAudioPlan(sb: Storyboard, plan: Plan, sounds: SoundMap = {}): AudioPlan {
  const sfx: SfxCue[] = [];
  for (const s of plan.scenes) for (const x of s.sfx) {
    const r = resolveSound(x.sound, sounds);
    sfx.push({src: r.src, sound: x.sound, scene: s.id, frame: s.from + x.frame, volume: Math.min(1, dbToGain(x.gain ?? r.gain ?? LEVELS.sfx))});
  }
  return {sfx, voice: voiceSpans(plan), ...(sb.music ? {music: {src: resolveSound(sb.music.bed, sounds).src, volume: musicCurve(sb, plan)}} : {})};
}
