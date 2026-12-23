/**
 * Ideas for the next video, scouted once a day (8:00 by default) from the series, the numbers, the comments and the news.
 * Each one starts a video, is talked through, saved, or dropped with a reason the next scout reads.
 */
import {useCallback, useEffect, useState} from 'react';
import {api, type IdeaView, type IdeasView} from '../api';
import {errText, useStudio} from '../App';
import {IdeaCard, ideaTag} from '../parts/IdeaCard';
import {PageHead} from '../parts/Page';
import {go, href} from '../route';

type Show = 'new' | 'saved' | 'dropped';
const ABOUT: Record<Show, string> = {
  new: 'From your series, your numbers and this week\'s news. Start one, or talk it through with me first.',
  saved: 'Ideas you kept for later.',
  dropped: 'The next scout reads why you dropped these and stays away from them.',
};
const NONE: Record<Show, string> = {new: 'No new ideas are waiting.', saved: 'Nothing saved yet.', dropped: 'Nothing dropped.'};
/** "8:00 AM" today; another day says which: "tomorrow 8:00 AM", "Mon 8:00 AM". */
const time = (iso: string) => {
  const d = new Date(iso), day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), off = Math.round((day(d) - day(new Date())) / 864e5);
  return `${off === 0 ? '' : off === 1 ? 'tomorrow ' : off === -1 ? 'yesterday ' : `${d.toLocaleDateString(undefined, {weekday: 'short'})} `}${d.toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'})}`;
};

export function Ideas({channel}: {channel: string}) {
  const {toast, title} = useStudio();
  const [v, setV] = useState<IdeasView | null>(null);
  const [err, setErr] = useState('');
  const [show, setShow] = useState<Show>('new');
  const [acting, setActing] = useState(false);
  const load = useCallback(() => api.ideas(channel).then((x) => { setV(x); setErr(''); }, (e) => setErr(errText(e))), [channel]);
  useEffect(() => { title('Ideas'); setV(null); setShow('new'); void load(); }, [load, title]);
  // While a scout runs (Scout now, or a run time), look again every few seconds.
  useEffect(() => { if (!v?.running) return; const t = setInterval(() => void load(), 5000); return () => clearInterval(t); }, [v?.running, load]);
  const act = async (i: IdeaView, action: 'save' | 'unsave' | 'drop' | 'restore', reason?: string) => {
    setActing(true);
    try {
      setV(await api.ideaAction(channel, i.id, action, reason));
      if (action === 'drop') toast(`Dropped${reason ? `: ${reason}` : ''}. The next scout reads this; Dropped can restore it.`);
    } catch (e) { toast(errText(e), true); } finally { setActing(false); }
  };
  const scout = async () => { try { setV(await api.scoutIdeas(channel)); toast('Scouting ideas: this takes a few minutes. You can keep working.'); } catch (e) { toast(errText(e), true); } };
  const of = (s: Show) => (v?.ideas ?? []).filter((i) => i.status === s);
  const list = of(show), tabs: [Show, string][] = [['new', 'New'], ['saved', 'Saved'], ['dropped', 'Dropped']];
  const series = (i: IdeaView) => v?.series.find((x) => x.id === i.series?.id);
  const due = (i: IdeaView) => { const d = show === 'new' && series(i)?.dueAt; return d ? new Date(d).toLocaleDateString(undefined, {day: 'numeric', month: 'short'}) : undefined; };
  return (
    <main className="page">
      <PageHead title="Ideas" about={ABOUT[show]}>
        <button className="btn" disabled={!v || v.running} onClick={() => void scout()}>{v?.running ? 'Scouting…' : 'Scout now'}</button>
        <a className="btn inv" href={href({page: 'new', channel})}>Use my own idea</a>
      </PageHead>
      {err && !v ? <p className="failed">{err}</p> : !v ? <div className="empty">Loading…</div> : (<>
        <div className="ideas-bar">
          <div className="seg" role="group" aria-label="Which ideas">{tabs.map(([id, name]) => <button key={id} className={`btn sm${show === id ? ' on' : ''}`} aria-pressed={show === id} onClick={() => setShow(id)}>{name} {of(id).length}</button>)}</div>
          <span className="muted">{[v.last ? `Last scout ${time(v.last.at)}` : 'Not scouted yet', v.next ? `next ${time(v.next)}` : 'daily scout is off'].join(', ')}</span>
        </div>
        {v.running ? <div className="scouting" role="status"><span className="dot live" /><span>Claude is reading your channel and this week's news ({v.model}). A few minutes; new ideas replace the waiting ones.</span></div> : null}
        {v.last && !v.last.ok && !v.running ? <div className="muted">The last scout did not finish{of('new').length ? ', so these ideas are from an earlier one' : ''}. Press Scout now to try again.{v.last.error ? <details className="why"><summary>What went wrong</summary>{v.last.error}</details> : null}</div> : null}
        {list.length ? <div className="ideas">{list.map((i, k) => (
          <IdeaCard key={i.id} idea={i} num={show === 'new' ? k + 1 : undefined} busy={acting} tag={ideaTag(i, series(i)?.title, due(i))}
            onStart={() => go({page: 'new', channel, slug: i.id})} onTalk={() => go({page: 'idea', channel, slug: i.id})}
            onSave={() => void act(i, i.status === 'saved' ? 'unsave' : 'save')} onDrop={(r) => void act(i, 'drop', r)} onRestore={() => void act(i, 'restore')} />
        ))}</div> : v.running ? null : <p className="muted">{NONE[show]}{show === 'new' ? ' Scout now looks for some.' : ''}</p>}
      </>)}
    </main>
  );
}
