/**
 * Sound tied to the picture. Pure: reads a storyboard, proposes one sound cue per visible event, and reports how much
 * of the video already has sound. `vp sfx <video>` prints the proposals, `--write` adds them to storyboard.json.
 *
 * A cue names a ROLE (whoosh, paper, pop...). The channel maps each role to a file in channel.yaml `sounds`; a role the
 * channel has no sound for is reported, never guessed. Existing cues are kept: nothing is proposed for an event that
 * already has a sound within 0.3 s, and a scene never gets more than `maxPerScene` proposals (a busy mix reads as noise).
 */
import type {SoundMap} from './mix';

export const SOUND_ROLES = {
  whoosh: 'air moving: a wipe, a zoom, a pan between sections',
  whip: 'short fast whoosh for a whip pan',
  paper: 'paper sliding or tearing: tear transition, cutouts and cards landing',
  slide: 'soft push: one sheet pushing the next',
  pop: 'small pop: a chip, pin, sticker or icon appearing',
  tick: 'one soft tick per counted item or counter step',
  draw: 'marker on paper: a circle, underline or arrow being drawn, a line chart drawing on',
  focus: 'low soft thump: an iris closing, a spotlight, a big number landing',
  shutter: 'camera shutter: a photo arriving full frame',
} as const;
export type SoundRole = keyof typeof SOUND_ROLES;

/** Transition name -> role. Unknown transitions get a whoosh; `cut` and `fade` are silent. */
export const TRANSITION_SOUND: Record<string, SoundRole | null> = {
  cut: null, fade: null, dotWipe: 'whoosh', iris: 'focus', lineWipe: 'whoosh', pan: 'whoosh', zoomThrough: 'whoosh', whip: 'whip', push: 'slide', tear: 'paper',
};
/** Component name -> role for its entry (at the scene's first beat). Names from @studio/video-core; channels can add their own. */
export const COMPONENT_SOUND: Record<string, SoundRole> = {
  Annotate: 'draw', LineChart: 'draw', Pictogram: 'tick', Counter: 'tick', BigReveal: 'focus', BigNumber: 'focus', Puppet: 'paper', Cutout: 'paper',
  CardRow: 'paper', PinBoard: 'pop', Callouts: 'pop', Chips: 'pop', FullBleed: 'shutter', Photo: 'shutter', Compare: 'slide', MapZoom: 'whoosh', Parallax: 'whoosh', Character: 'pop', Object3D: 'whoosh',
};

type CueScene = {id: string; component: string; motion?: {transition?: string}; sfx?: {sound: string; at?: string | number}[]; props?: unknown};
type CueBoard = {scenes: CueScene[]};
export type CueProposal = {scene: string; sound: SoundRole; at: string | number; why: string};

const TIME_KEY = /^(at|.+At)$/;
/** Time props in a scene's props, in reading order: "@marker", "@marker+0.4", seconds. */
export const timeProps = (props: unknown): (string | number)[] => {
  const out: (string | number)[] = [];
  const walk = (v: unknown, key?: string) => {
    if (Array.isArray(v)) { v.forEach((x) => walk(x, key)); return; }
    if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) walk(x, k); return; }
    if (key && TIME_KEY.test(key) && (typeof v === 'number' || (typeof v === 'string' && /^(@|end|\d)/.test(v)))) out.push(v as string | number);
  };
  walk(props);
  return out;
};
const atKey = (at: string | number | undefined) => String(at ?? 0);

/** Proposals for every scene. `extra` adds or overrides component roles (a channel's own components). */
export function suggestSfx(sb: CueBoard, o: {maxPerScene?: number; components?: Record<string, SoundRole>} = {}): CueProposal[] {
  const max = o.maxPerScene ?? 2; const comp = {...COMPONENT_SOUND, ...o.components}; const out: CueProposal[] = [];
  sb.scenes.forEach((s, i) => {
    const have = new Set((s.sfx ?? []).map((x) => atKey(x.at))); const mine: CueProposal[] = [];
    const role = comp[s.component];
    if (role) {
      const first = timeProps(s.props)[0] ?? 0;
      if (!have.has(atKey(first))) mine.push({scene: s.id, sound: role, at: first, why: `${s.component} enters`});
    }
    const t = s.motion?.transition;
    if (t && i < sb.scenes.length - 1) {
      const r = t in TRANSITION_SOUND ? TRANSITION_SOUND[t] : 'whoosh';
      // The sound starts a little before the cut so its body lands on it.
      if (r && !(s.sfx ?? []).some((x) => String(x.at ?? '').startsWith('end'))) mine.push({scene: s.id, sound: r, at: 'end-0.25', why: `${t} into ${sb.scenes[i + 1].id}`});
    }
    out.push(...mine.slice(0, max));
  });
  return out;
}

/** Add proposals to a storyboard object (mutates and returns it). Roles the channel has no sound for are skipped. */
export function applySfx<T extends CueBoard>(sb: T, proposals: CueProposal[], sounds: SoundMap): {board: T; added: number; missing: SoundRole[]} {
  const missing = new Set<SoundRole>(); let added = 0;
  for (const p of proposals) {
    if (!(p.sound in sounds)) { missing.add(p.sound); continue; }
    const s = sb.scenes.find((x) => x.id === p.scene); if (!s) continue;
    (s.sfx ??= []).push({sound: p.sound, at: p.at}); added += 1;
  }
  return {board: sb, added, missing: [...missing]};
}

export type SoundStats = {scenes: number; scenesWithSfx: number; cues: number; transitions: number; transitionsWithSound: string[]; silentTransitions: string[]};
/** How much of the video has sound tied to the picture. A transition counts as sounded when its scene has a cue at "end…". */
export function soundStats(sb: CueBoard): SoundStats {
  const withT = sb.scenes.filter((s, i) => i < sb.scenes.length - 1 && s.motion?.transition && TRANSITION_SOUND[s.motion.transition] !== null);
  const sounded = withT.filter((s) => (s.sfx ?? []).some((x) => String(x.at ?? '').startsWith('end')));
  return {
    scenes: sb.scenes.length, scenesWithSfx: sb.scenes.filter((s) => s.sfx?.length).length, cues: sb.scenes.reduce((n, s) => n + (s.sfx?.length ?? 0), 0),
    transitions: withT.length, transitionsWithSound: sounded.map((s) => s.id), silentTransitions: withT.filter((s) => !sounded.includes(s)).map((s) => s.id),
  };
}
