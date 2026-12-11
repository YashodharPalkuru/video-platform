import {registerRoot} from 'remotion';
import {createVideoRoot} from '../../../src/render/createVideo';
import {registry} from './registry';
import sample from '../videos/hello/storyboard.json';

registerRoot(createVideoRoot({registry, languages: ['en', 'es'], sample: sample as never, background: (t) => (t === 'dark' ? '#111' : '#F2F2F2'), units: {es: 'metric'}}));
