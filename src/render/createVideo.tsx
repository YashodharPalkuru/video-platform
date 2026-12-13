/**
 * The storyboard renderer, channel-agnostic. A channel's Remotion entry builds its root from its own registry and kit:
 *
 *   registerRoot(createVideoRoot({registry, languages: ['en', 'hi'], sample, background: (_t, ground) => resolveGround(ground).colors.bg,
 *     SceneProvider: ({scene, ground, lang, children}) => <VideoProvider ground={ground} lang={lang}>{children}</VideoProvider>,
 *     Caption}));
 *
 * One composition per language (id `Video-<lang>`); `vp stills/render` pass any storyboard via inputProps.
 */
import React from 'react';
import {AbsoluteFill, Audio, CalculateMetadataFunction, Composition, interpolate, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {Lang, Storyboard, StoryboardInput, defaultGround} from '../schema/storyboard';
import {buildPlan, Plan, PlannedScene} from '../engine/plan';
import {configureQuantities, type System} from '../engine/quantities';
import type {VoiceManifest} from '../engine/voice-types';
import {buildAudioPlan, type SoundMap} from '../audio/mix';
import {QaProbe, QA_ROOT_ATTR} from './qa-probe';

/** `sounds` = channel.yaml sounds (vp stills/render pass it; Studio falls back to VideoConfig.sounds). */
/** Music bed volume at a frame. Remotion can ask for a fractional frame (stills, playback rate): round it, or the
 *  array lookup gives undefined and Remotion throws 'returned NaN' (microwave reel Stills, 13 Dec). */
export const musicVolumeAt = (v: ArrayLike<number>, f: number) => (v.length ? v[Math.min(v.length - 1, Math.max(0, Math.round(f)))] ?? 0 : 0);

export type VideoProps = {storyboard: StoryboardInput; lang: Lang; manifest?: VoiceManifest | null; plan?: Plan; sounds?: SoundMap; /** vp qa only: measure on-screen text and log it (qa-probe.tsx). */ qa?: boolean};
type Theme = 'light' | 'dark';

/**
 * ground = the scene's ground name (scene.ground, else meta.ground). Videos have no light/dark mode: theme is only the
 * light or dark base of that ground, for kits that need it (shadows, blend modes).
 */
export type SceneContext = {scene: PlannedScene; theme: Theme; ground: string; lang: Lang; pace: number; drift: boolean; durationInFrames: number};

/** light/dark of the platform's ground names (@studio/video-core grounds). Channels with other grounds pass VideoConfig.groundTheme. */
export const GROUND_THEME: Record<string, Theme> = {light: 'light', paper: 'light', dark: 'dark', ink: 'dark', accent: 'dark', blueprint: 'dark', deep: 'dark', photo: 'dark'};

export type VideoConfig = {
  /** Component name -> {component}. The same object validate uses (with prop schemas). */
  registry: Record<string, {component: React.ComponentType<any>}>;
  /** Languages to register compositions for (channel.yaml languages). */
  languages: Lang[];
  /** Storyboard shown in Studio before any is passed in. */
  sample: StoryboardInput;
  /** Page colour behind every scene: gets the video's default ground (meta.ground) and its light/dark base. */
  background: (theme: Theme, ground: string) => string;
  /** light/dark base of a ground name; default GROUND_THEME, then light for unknown names. */
  groundTheme?: (ground: string) => Theme | undefined;
  /** Wraps each scene: the channel's kit provider (theme, ground, language, timing). Pass `ground` to the kit's VideoProvider. */
  SceneProvider?: React.FC<SceneContext & {children: React.ReactNode}>;
  /**
   * Burned-in captions (storyboard meta.burnCaptions). Words are frames within the scene; `style` is meta.captionStyle
   * (vp shorts sets the channel's Shorts style). Kits that take seconds: `Caption: captionsInSeconds(Captions)`.
   */
  Caption?: React.FC<{words: PlannedScene['words']; style?: string}>;
  /** Components that run their own camera (no slow push-in). */
  ownCamera?: string[];
  /** channel.yaml units / locales, so on-screen quantities match the CLI. */
  units?: Record<string, System>;
  /** channel.yaml audience.country: sets the English unit default (US units for US, else metric). */
  country?: string;
  locales?: Record<string, string>;
  /** Sound ids -> files (same shape as channel.yaml sounds), for Studio previews. */
  sounds?: SoundMap;
  /**
   * Scene transitions (motion.transition). Wraps each scene's content: `enter` is the previous scene's transition,
   * `exit` this scene's. Without it, scenes use the built-in cut/fade/slide enter.
   */
  Transition?: React.FC<{enter?: string; exit?: string; durationInFrames: number; children: React.ReactNode}>;
};

/** Durations follow the voice: read the manifest for this language, then plan every scene in frames. */
export const calculateMetadata: CalculateMetadataFunction<VideoProps> = async ({props}) => {
  const sb = Storyboard.parse(props.storyboard);
  let manifest = props.manifest ?? null;
  if (!manifest) {
    try {
      const r = await fetch(staticFile(`voice/${sb.meta.slug}/${props.lang}/manifest.json`));
      if (r.ok) manifest = (await r.json()) as VoiceManifest;
    } catch {
      /* no voice yet: plan uses estimated timing */
    }
  }
  const plan = buildPlan(sb, props.lang, manifest);
  return {durationInFrames: Math.max(1, plan.durationInFrames), fps: sb.meta.fps, width: sb.meta.width, height: sb.meta.height, props: {...props, manifest, plan}};
};

export const createVideo = (cfg: VideoConfig): React.FC<VideoProps> => {
  configureQuantities({units: cfg.units, locales: cfg.locales, country: cfg.country});
  const own = new Set(cfg.ownCamera ?? []);
  const Wrap = cfg.SceneProvider ?? (({children}: {children: React.ReactNode}) => <>{children}</>);

  const baseOf = (ground: string): Theme => (cfg.groundTheme?.(ground) ?? GROUND_THEME[ground]) ?? 'light';
  const SceneView: React.FC<{s: PlannedScene; prev?: string; lang: Lang; captions: boolean; captionStyle?: string; fps: number}> = ({s, prev, lang, captions, captionStyle, fps}) => {
    const C = cfg.registry[s.component]?.component;
    const f = useCurrentFrame();
    const T = cfg.Transition;
    const content = C ? <C {...s.props} /> : <div style={{color: 'red', fontSize: 60}}>Unknown component {s.component}</div>;
    const enter = s.motion.enter;
    const p = T || enter === 'cut' ? 1 : interpolate(f, [0, 10], [0, 1], {extrapolateRight: 'clamp'});
    const style: React.CSSProperties = enter === 'slide' && !T ? {transform: `translateX(${(1 - p) * 120}px)`, opacity: p} : {opacity: p};
    const body = (
      <AbsoluteFill style={style}>
        {/* Camera push: 2D scenes keep moving. Components in ownCamera (3D, maps) run their own. */}
        <AbsoluteFill style={own.has(s.component) || s.props.stage ? undefined : {transform: `scale(${interpolate(f, [0, s.durationInFrames], [1, 1.04], {extrapolateRight: 'clamp'})})`}}>
          {/* preroll: the component starts part-way into its animation (frame 0 shows settled content). */}
          {s.motion.preroll ? <Sequence from={-Math.round(s.motion.preroll * fps)} layout="none" name="preroll">{content}</Sequence> : content}
        </AbsoluteFill>
      </AbsoluteFill>
    );
    return (
      <Wrap scene={s} theme={baseOf(s.ground)} ground={s.ground} lang={lang} pace={s.motion.pace} drift={s.motion.drift} durationInFrames={s.durationInFrames}>
        {T ? <T enter={prev ?? (enter === 'cut' ? 'cut' : 'fade')} exit={s.motion.transition} durationInFrames={s.durationInFrames}>{body}</T> : body}
        {s.audio ? <Sequence from={s.audio.startFrame} layout="none"><Audio src={staticFile(s.audio.src)} /></Sequence> : null}
        {captions && cfg.Caption ? <cfg.Caption words={s.words} style={captionStyle} /> : null}
      </Wrap>
    );
  };

  const url = (src: string) => (/^https?:/.test(src) ? src : staticFile(src));
  const Soundtrack: React.FC<{sb: Storyboard; plan: Plan; sounds: SoundMap}> = ({sb, plan, sounds}) => {
    const a = React.useMemo(() => buildAudioPlan(sb, plan, sounds), [sb, plan, sounds]);
    return (
      <>
        {a.music && (
          <Sequence from={0} durationInFrames={plan.durationInFrames} layout="none" name="Music bed">
            <Audio src={url(a.music.src)} loop volume={(f) => musicVolumeAt(a.music!.volume, f)} />
          </Sequence>
        )}
        {a.sfx.map((x, i) => (
          <Sequence key={i} from={x.frame} layout="none" name={`sfx ${x.sound} (${x.scene})`}>
            <Audio src={url(x.src)} volume={x.volume} />
          </Sequence>
        ))}
      </>
    );
  };

  const Video: React.FC<VideoProps> = ({storyboard, lang, plan, sounds, qa}) => {
    const sb = React.useMemo(() => Storyboard.parse(storyboard), [storyboard]);
    if (!plan) return null;
    const ground = defaultGround(sb.meta);
    return (
      <AbsoluteFill style={{background: cfg.background(baseOf(ground), ground)}} {...{[QA_ROOT_ATTR]: ''}}>
        {plan.scenes.map((s, i) => (
          <Sequence key={s.id} from={s.from} durationInFrames={s.durationInFrames} name={s.id}>
            <SceneView s={s} prev={plan.scenes[i - 1]?.motion.transition} lang={lang} captions={!!sb.meta.burnCaptions} captionStyle={sb.meta.captionStyle} fps={plan.fps} />
          </Sequence>
        ))}
        {(sb.music || plan.scenes.some((s) => s.sfx.length)) && <Soundtrack sb={sb} plan={plan} sounds={sounds ?? cfg.sounds ?? {}} />}
        {qa ? <QaProbe /> : null}
      </AbsoluteFill>
    );
  };
  return Video;
};

/** Root with one `Video-<lang>` composition per language. Pass `extra` for the channel's own compositions. */
export const createVideoRoot = (cfg: VideoConfig, extra?: React.ReactNode): React.FC => {
  const Video = createVideo(cfg);
  return () => (
    <>
      {cfg.languages.map((lang) => (
        <Composition<any, VideoProps>
          key={lang}
          id={`Video-${lang}`}
          component={Video}
          calculateMetadata={calculateMetadata}
          defaultProps={{storyboard: cfg.sample, lang}}
          durationInFrames={300}
          fps={30}
          width={1920}
          height={1080}
        />
      ))}
      {extra}
    </>
  );
};
export * from './adapters';
