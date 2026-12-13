import React from 'react';
import {registerRoot, continueRender, delayRender} from 'remotion';
import {Captions, VideoProvider, loadFonts} from '@studio/video-core';
import {captionsInSeconds, createVideoRoot} from '@studio/video-platform/render';
import {registry} from './registry';
import sample from '../videos/kettle/storyboard.json';

const h = delayRender('fonts'); loadFonts().then(() => continueRender(h));
registerRoot(createVideoRoot({
  registry, languages: ['en', 'es'], sample: sample as never,
  background: (t) => (t === 'dark' ? '#0B1C2C' : '#FFF8EE'),
  // Brand: video-core components in this channel's own colours (not Monodot red), on each scene's ground. theme = the
  // ground's light/dark base (tints the plain light and ink grounds). cues = voice markers, in frames.
  SceneProvider: ({scene, theme, ground, lang, children}) => <VideoProvider ground={ground} lang={lang as never} cues={scene.markers} colors={{accent: '#1F7A8C', accentText: '#1F7A8C', bg: theme === 'dark' ? '#0B1C2C' : '#FFF8EE'}}>{children}</VideoProvider>,
  // Burned-in captions (Shorts): video-core styles karaoke | build | standard, picked by channel.yaml shorts.captions.
  Caption: captionsInSeconds(Captions),
}));
