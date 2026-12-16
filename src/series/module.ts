/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'series',
  title: 'Series',
  where: '`src/series/`, `vp series`, `series/<id>/` in the channel',
  order: 66,
  summary: 'series inside a channel, like a playlist with a story: series/<id>/series.yaml (title, short code, YouTube playlist per language) and bible.md (hero, format, recurring elements, story so far) that every episode\'s Claude reads first; a video joins with video.json {series, episode}; publish adds each episode to the series playlist',
  commands: [
    {name: 'series', file: 'series', usage: ['vp series [list|new "<title>"|add <slug> <series>|remove <slug>|playlist <series> --set <id>|--create]   series in the channel and their playlists']},
  ],
});
