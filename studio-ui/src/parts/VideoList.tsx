/** The channel's videos in the side drawer, to jump from one to another: each series (playlist), then the single videos;
 *  within each, the ones in progress first, then the finished ones, most recently used first. Home has the full list. */
import {useEffect, useState} from 'react';
import type {SeriesSummary, VideoSummary} from '../../../src/studio/api-types';
import {api} from '../api';
import {useStudio} from '../App';
import {href} from '../route';
import {Icon} from '../icons';
import {stateText} from './videos';

export function VideoList({channel, slug, onPick}: {channel: string; slug?: string; onPick?: () => void}) {
  const {ws} = useStudio();
  const ch = ws?.channels.find((c) => c.id === channel);
  const [series, setSeries] = useState<SeriesSummary[]>([]);
  const [shut, setShut] = useState<Record<string, boolean>>({dropped: true});
  useEffect(() => { api.series(channel).then((r) => setSeries(r.series), () => setSeries([])); }, [channel, ch?.videos.length]);
  // Dropped ideas leave every list but their own group at the end (closed until opened).
  const all = ch?.videos ?? [];
  const videos = all.filter((v) => !v.dropped);
  const dropped = all.filter((v) => v.dropped).sort((a, b) => (b.dropped!.at > a.dropped!.at ? 1 : -1));
  // Videos being worked on first (most recently used first), finished ones after them.
  const byUse = (a: VideoSummary, b: VideoSummary) => Number(!!a.done) - Number(!!b.done) || b.updated - a.updated;
  const inSeries = (id: string) => videos.filter((v) => v.series?.id === id).sort(byUse);
  const lastUse = (id: string) => Math.max(0, ...videos.filter((v) => v.series?.id === id).map((v) => v.updated));
  // a series known only from its videos (no series.yaml) still gets its group
  const groups = [...series.map((x) => ({id: x.id, title: x.title})), ...[...new Set(videos.map((v) => v.series?.id).filter((x): x is string => !!x && !series.some((s) => s.id === x)))].map((id) => ({id, title: videos.find((v) => v.series?.id === id)!.series!.title}))];
  groups.sort((a, b) => lastUse(b.id) - lastUse(a.id));
  const single = videos.filter((v) => !v.series).sort(byUse);
  const Group = ({id, title, list, count}: {id: string; title: string; list: VideoSummary[]; count?: boolean}) => (
    <section className="lib-g">
      <button className="lib-h mono" aria-expanded={!shut[id]} onClick={() => setShut({...shut, [id]: !shut[id]})}>
        <span className={`lib-caret${shut[id] ? ' shut' : ''}`}><Icon name="down" size={12} /></span>{title}{count ? <span className="lib-n">{list.length}</span> : null}
      </button>
      {shut[id] ? null : list.length ? list.map((v) => <Item key={v.slug} channel={channel} v={v} on={v.slug === slug} ep={id !== 'single' && id !== 'dropped'} onPick={onPick} />)
        : <span className="lib-empty">No videos yet</span>}
    </section>
  );
  return (
    <nav className="lib" aria-label="Videos">
      <span className="mono lib-chname">{ch?.name ?? channel}</span>
      <a className="lib-new" href={href({page: 'new', channel})} onClick={onPick}><Icon name="plus" size={14} /> New video</a>
      {videos.length ? null : <span className="lib-empty">No videos yet. Start one with New video.</span>}
      {groups.map((g) => <Group key={g.id} id={g.id} title={g.title} list={inSeries(g.id)} count />)}
      {single.length ? <Group id="single" title={groups.length ? 'Single videos' : 'Videos'} list={single} count /> : null}
      {dropped.length ? <Group id="dropped" title="Dropped" list={dropped} count /> : null}
    </nav>
  );
}

const Item = ({channel, v, on, ep, onPick}: {channel: string; v: VideoSummary; on: boolean; ep: boolean; onPick?: () => void}) => (
  <a className={`lib-v${on ? ' on' : ''}`} href={href({channel, slug: v.slug})} aria-current={on ? 'page' : undefined} onClick={onPick}>
    {v.done && !v.busy ? <span className="lib-done" aria-hidden><Icon name="check" size={12} /></span> : <span className={`dot${v.busy ? ' rec' : v.waiting ? ' turn' : ''}`} aria-hidden />}
    <span className="lib-t">{ep && v.series?.episode ? <span className="lib-ep">{v.series.episode}</span> : null}{v.title}</span>
    <span className={`lib-s${v.busy ? ' rec' : ''}`}>{v.dropped ? 'Dropped' : stateText(v)}{v.archived ? ' · renders on the drive' : ''}</span>
  </a>
);
