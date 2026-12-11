import React from 'react';
import {registerRoot, continueRender, delayRender} from 'remotion';
import {VideoProvider, loadFonts, tokens} from '@studio/video-core';
import {createVideoRoot} from '@studio/video-platform/render';
import {registry} from './registry';
import sample from '../videos/kettle/storyboard.json';

const h = delayRender('fonts'); loadFonts().then(() => continueRender(h));
registerRoot(createVideoRoot({
  registry, languages: ['en', 'es'], sample: sample as never,
  background: (t) => (t === 'dark' ? '#0B1C2C' : '#FFF8EE'),
  // Brand: video-core components in this channel's own colours (not Monodot red).
  SceneProvider: ({theme, lang, children}) => <VideoProvider mode={theme} lang={lang as never} colors={{accent: '#1F7A8C', accentText: '#1F7A8C', bg: theme === 'dark' ? '#0B1C2C' : '#FFF8EE'}}>{children}</VideoProvider>,
}));
