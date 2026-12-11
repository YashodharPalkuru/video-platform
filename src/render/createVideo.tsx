/**
 * The storyboard renderer, channel-agnostic. A channel's Remotion entry builds its root from its own registry and kit:
 *
 *   registerRoot(createVideoRoot({registry, languages: ['en', 'hi'], sample, background: (t) => color[t].bg,
 *     SceneProvider: ({scene, theme, lang, children}) => <VideoProvider mode={theme} lang={lang}>{children}</VideoProvider>,
 *     Caption}));
 *
 * One composition per language (id `Video-<lang>`); `vp stills/render` pass any storyboard via inputProps.
 */
import React from 'react';
import {AbsoluteFill, Audio, CalculateMetadataFunction, Composition, interpolate, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {Lang, Storyboard, StoryboardInput} from '../schema/storyboard';
import {buildPlan, Plan, PlannedScene} from '../engine/plan';
import {configureQuantities, type System} from '../engine/quantities';
import type {VoiceManifest} from '../engine/voice-types';

export type VideoProps = {storyboard: StoryboardInput; lang: Lang; manifest?: VoiceManifest | null; plan?: Plan};
type Theme = 'light' | 'dark';

export type SceneContext = {scene: PlannedScene; theme: Theme; lang: Lang; pace: number; drift: boolean; durationInFrames: number};

export type VideoConfig = {
  /** Component name -> {component}. The same object validate uses (with prop schemas). */
  registry: Record<string, {component: React.ComponentType<any>}>;
  /** Languages to register compositions for (channel.yaml languages). */
  languages: Lang[];
  /** Storyboard shown in Studio before any is passed in. */
  sample: StoryboardInput;
  /** Page colour behind every scene. */
  background: (theme: Theme) => string;
  /** Wraps each scene: the channel's kit provider (theme, language, timing). */
  SceneProvider?: React.FC<SceneContext & {children: React.ReactNode}>;
  /** Burned-in captions (storyboard meta.burnCaptions). Words are frames within the scene. */
  Caption?: React.FC<{words: PlannedScene['words']}>;
  /** Components that run their own camera (no slow push-in). */
  ownCamera?: string[];
  /** channel.yaml units / locales, so on-screen quantities match the CLI. */
  units?: Record<string, System>;
  locales?: Record<string, string>;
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
  configureQuantities({units: cfg.units, locales: cfg.locales});
  const own = new Set(cfg.ownCamera ?? []);
  const Wrap = cfg.SceneProvider ?? (({children}: {children: React.ReactNode}) => <>{children}</>);

  const SceneView: React.FC<{s: PlannedScene; theme: Theme; lang: Lang; captions: boolean}> = ({s, theme, lang, captions}) => {
    const C = cfg.registry[s.component]?.component;
    const f = useCurrentFrame();
    const enter = s.motion.enter;
    const p = enter === 'cut' ? 1 : interpolate(f, [0, 10], [0, 1], {extrapolateRight: 'clamp'});
    const style: React.CSSProperties = enter === 'slide' ? {transform: `translateX(${(1 - p) * 120}px)`, opacity: p} : {opacity: p};
    return (
      <Wrap scene={s} theme={theme} lang={lang} pace={s.motion.pace} drift={s.motion.drift} durationInFrames={s.durationInFrames}>
        <AbsoluteFill style={style}>
          {/* Camera push: 2D scenes keep moving. Components in ownCamera (3D, maps) run their own. */}
          <AbsoluteFill style={own.has(s.component) ? undefined : {transform: `scale(${interpolate(f, [0, s.durationInFrames], [1, 1.04], {extrapolateRight: 'clamp'})})`}}>
            {C ? <C {...s.props} /> : <div style={{color: 'red', fontSize: 60}}>Unknown component {s.component}</div>}
          </AbsoluteFill>
        </AbsoluteFill>
        {s.audio ? <Sequence from={s.audio.startFrame} layout="none"><Audio src={staticFile(s.audio.src)} /></Sequence> : null}
        {captions && cfg.Caption ? <cfg.Caption words={s.words} /> : null}
      </Wrap>
    );
  };

  const Video: React.FC<VideoProps> = ({storyboard, lang, plan}) => {
    if (!plan) return null;
    const sb = storyboard as Storyboard;
    const theme = sb.meta.theme ?? 'light';
    return (
      <AbsoluteFill style={{background: cfg.background(theme)}}>
        {plan.scenes.map((s) => (
          <Sequence key={s.id} from={s.from} durationInFrames={s.durationInFrames} name={s.id}>
            <SceneView s={s} theme={theme} lang={lang} captions={!!sb.meta.burnCaptions} />
          </Sequence>
        ))}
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
