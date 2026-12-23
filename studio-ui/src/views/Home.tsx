/** Home: every video of the channel, the ones that wait for the owner first. Ideas and the new-video form have their own pages. */
import {useEffect, useState} from 'react';
import type {VideoSummary} from '../../../src/studio/api-types';
import {api} from '../api';
import {useStudio} from '../App';
import {ago} from '../format';
import {Icon} from '../icons';
import {PageHead} from '../parts/Page';
import {byUse, stateOf, stateText, type VideoState} from '../parts/videos';
import {href} from '../route';

/** The groups, in order. A video is in the first one that takes its state. */
const GROUPS: {id: string; name: string; states: VideoState[]; shut?: boolean}[] = [
  {id: 'turn', name: 'Your turn', states: ['waiting']},
  {id: 'going', name: 'In progress', states: ['busy', 'open']},
  {id: 'done', name: 'Finished', states: ['done']},
  {id: 'dropped', name: 'Dropped', states: ['dropped'], shut: true},
];
/** From this many videos on, a search box helps more than it takes space. */
const SEARCH_FROM = 9;

export function Home({channel}: {channel: string}) {
  const {ws, title} = useStudio();
  const ch = ws?.channels.find((c) => c.id === channel), all = ch?.videos ?? [];
  const [ideas, setIdeas] = useState(0);
  const [series, setSeries] = useState('');
  const [find, setFind] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  useEffect(() => { title(undefined); setSeries(''); setFind(''); api.ideas(channel).then((v) => setIdeas(v.ideas.filter((i) => i.status === 'new').length), () => setIdeas(0)); }, [channel, title]);
  const inSeries = new Map(all.filter((v) => v.series && !v.dropped).map((v) => [v.series!.id, v.series!.title]));
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = all.filter((v) => (!series || v.series?.id === series) && words.every((w) => `${v.title} ${v.series?.title ?? ''}`.toLowerCase().includes(w)));
  return (
    <main className="page">
      <PageHead title="Videos" about={ch ? `Everything ${ch.name} is making and has made.` : undefined}>
        {ideas ? <a className="btn" href={href({page: 'ideas', channel})}>{ideas} new idea{ideas === 1 ? '' : 's'}</a> : null}
        <a className="btn inv" href={href({page: 'new', channel})}><Icon name="plus" size={14} /> New video</a>
      </PageHead>
      {inSeries.size || all.length >= SEARCH_FROM ? (
        <div className="v-filter">
          {all.length >= SEARCH_FROM ? <input className="input" type="search" aria-label="Find a video" placeholder="Find a video" value={find} onChange={(e) => setFind(e.target.value)} /> : null}
          {inSeries.size ? <select className="pill" aria-label="Series" value={series} onChange={(e) => setSeries(e.target.value)}>
            <option value="">All series</option>{[...inSeries].map(([id, t]) => <option key={id} value={id}>{t}</option>)}
          </select> : null}
        </div>
      ) : null}
      {!all.length ? (
        <section className="panel v-none"><h2>No videos yet</h2><p className="muted">Say what the first one should explain, or start from an idea.</p>
          <div className="row"><a className="btn inv" href={href({page: 'new', channel})}>New video</a><a className="btn" href={href({page: 'ideas', channel})}>See ideas</a></div></section>
      ) : !shown.length ? <p className="muted">No video matches that.</p> : GROUPS.map((g) => {
        const list = shown.filter((v) => g.states.includes(stateOf(v))).sort(byUse);
        if (!list.length) return null;
        const on = open[g.id] ?? (!g.shut || !!find);
        return (
          <section key={g.id} className="v-group" aria-label={g.name}>
            <h2><button aria-expanded={on} onClick={() => setOpen({...open, [g.id]: !on})}><span className={`lib-caret${on ? '' : ' shut'}`}><Icon name="down" size={14} /></span>{g.name}<span className="v-n">{list.length}</span></button></h2>
            {on ? <ul className="v-list">{list.map((v) => <li key={v.slug}><Row channel={channel} v={v} /></li>)}</ul> : null}
          </section>
        );
      })}
    </main>
  );
}

const Row = ({channel, v}: {channel: string; v: VideoSummary}) => {
  const s = stateOf(v);
  return (
    <a className="v-row" href={href({channel, slug: v.slug})}>
      <span className="v-name"><b>{v.title}</b>{v.series ? <span className="muted">{v.series.title}{v.series.episode ? `, episode ${v.series.episode}` : ''}</span> : null}</span>
      <span className={`v-state ${s}`}>{s === 'busy' ? <span className="dot live" /> : s === 'waiting' ? <span className="dot red" /> : s === 'done' ? <Icon name="check" size={14} /> : <span className="dot" />}{s === 'waiting' && v.now ? v.now : stateText(v)}</span>
      <span className="v-when muted">{ago(v.updated)}</span>
    </a>
  );
};
