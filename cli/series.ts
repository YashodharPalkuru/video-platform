/**
 * vp series                                   list the channel's series and their episodes
 * vp series new "<title>" [--code ai] [--about "..."]   new series: series/<id>/series.yaml + bible.md
 * vp series add <slug> <series> [--episode N]  put a video in a series (video.json); N defaults to the next one
 * vp series remove <slug>                      take a video out of its series
 * vp series playlist <series> --set <playlist id> [--lang en|*]
 * vp series playlist <series> --create [--lang en|*] [--privacy private|unlisted|public]
 *                                              the YouTube playlist publish adds each episode to (--create: 50 quota units)
 * Series live in series/<id>/ of the channel; see src/series/series.ts.
 */
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {loadChannel} from './channel';
import {apiFor} from './youtube-session';
import {createSeries, episodesOf, listSeries, nextEpisode, readSeries, readVideoSeries, savePlaylist, setVideoSeries} from '../src/series/series';

const argv = process.argv.slice(2);
const arg = (k: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
const pos = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--') && !['--create'].includes(argv[i - 1])));
const die = (m: string): never => { console.error(m); process.exit(2); };
const ch = loadChannel();
const videos = ch.paths.videos;
const [sub, a1, a2] = pos;

if (!sub || sub === 'list') {
  const all = listSeries('.');
  if (!all.length) console.log('no series yet: vp series new "<title>"');
  for (const s of all) {
    const eps = episodesOf(videos, s.id);
    const pl = Object.entries(s.playlists).map(([l, id]) => `${l}: ${id}`).join(', ');
    console.log(`${s.id} (${s.code}) ${s.title}${pl ? ` · playlist ${pl}` : ' · no playlist'}`);
    for (const e of eps) console.log(`  ${e.episode ? `ep ${String(e.episode).padStart(2)}` : 'ep  ?'}  ${e.slug}`);
  }
} else if (sub === 'new') {
  if (!a1) die('usage: vp series new "<title>" [--code ai] [--about "..."]');
  const s = createSeries('.', {title: a1, code: arg('code'), about: arg('about')});
  console.log(`made series ${s.id} (code ${s.code}): series/${s.id}/series.yaml and bible.md (fill the bible in)`);
} else if (sub === 'add') {
  if (!a1 || !a2) die('usage: vp series add <slug> <series> [--episode N]');
  const vdir = join(videos, a1);
  if (!existsSync(vdir)) die(`no video ${a1} in ${videos}/`);
  const s = readSeries('.', a2) ?? die(`no series ${a2} (vp series lists them)`);
  const cur = readVideoSeries(vdir);
  const ep = arg('episode') ? Number(arg('episode')) : cur.series === s.id && cur.episode ? cur.episode : nextEpisode(videos, s.id);
  if (!Number.isInteger(ep) || ep < 1 || ep > 999) die('--episode: a whole number from 1');
  const clash = episodesOf(videos, s.id).find((e) => e.episode === ep && e.slug !== a1);
  if (clash) console.log(`note: ${clash.slug} is also episode ${ep}`);
  setVideoSeries(vdir, s.id, ep);
  console.log(`${a1}: ${s.title}, episode ${ep}`);
} else if (sub === 'remove') {
  if (!a1) die('usage: vp series remove <slug>');
  setVideoSeries(join(videos, a1), null);
  console.log(`${a1}: in no series`);
} else if (sub === 'playlist') {
  const s = (a1 && readSeries('.', a1)) || die('usage: vp series playlist <series> --set <id> | --create [--lang en] [--privacy private]');
  const lang = arg('lang') ?? '*';
  if (lang !== '*' && !ch.languages.includes(lang)) die(`--lang: one of ${ch.languages.join(', ')} or *`);
  let id = arg('set');
  if (!id && argv.includes('--create')) {
    const privacy = (arg('privacy') ?? 'private') as 'private' | 'unlisted' | 'public';
    if (!['private', 'unlisted', 'public'].includes(privacy)) die('--privacy: private, unlisted or public');
    id = await apiFor(ch, 'publish').createPlaylist(lang === '*' ? s.title : `${s.title} (${lang})`, s.about ?? '', privacy);
    console.log(`created the ${privacy} playlist "${s.title}" on YouTube: ${id}`);
  }
  if (!id) die('give --set <playlist id> or --create');
  savePlaylist('.', s.id, lang, id!);
  console.log(`${s.id}: episodes in ${lang === '*' ? 'every language' : lang} are added to playlist ${id} at publish`);
} else die(`vp series: unknown "${sub}" (list, new, add, remove, playlist)`);
