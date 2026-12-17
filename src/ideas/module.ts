/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'ideas',
  title: 'Video ideas',
  where: '`src/ideas/`, `vp ideas`, `ideas/ideas.json` in the channel, the studio home page',
  order: 67,
  summary: 'video ideas for the studio home page: a scout once a day, 8:00 by default (channel.yaml ideas.times) reads the channel, its series and their cadence, past and dropped videos, numbers and the news, and keeps the best ideas in ideas/ideas.json; the owner starts, saves, drops or talks one through',
  commands: [
    {name: 'ideas', file: 'ideas', usage: ['vp ideas scout [--if-due] [--all --workspace <dir>] | list   video ideas for the studio home page (ideas/ideas.json)']},
  ],
});
