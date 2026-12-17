/** Analytics: how each video did on YouTube and what it cost to make. Claude and images on your plans show as $0 with their API value. */
import {useEffect, useState} from 'react';
import type {Analytics} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {count, usd} from '../format';
import type {PanelRef, ToolJob} from '../../../src/studio/api-types';
import {Panel} from '../parts/Panel';

export function AnalyticsPage({channel}: {channel: string}) {
  const {title} = useStudio();
  const [a, setA] = useState<Analytics | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<string | undefined>();
  const [panels, setPanels] = useState<{panels: PanelRef[]; jobs: ToolJob[]} | null>(null);
  const [tab, setTab] = useState<string | null>(null);
  const loadPanels = () => api.panels(channel).then(setPanels, () => setPanels(null));
  useEffect(() => { title('Analytics'); }, [title]);
  useEffect(() => { void loadPanels(); }, [channel]);
  useEffect(() => { api.analytics(channel, sel).then((x) => { setA(x); setErr(null); }, (e) => setErr(errText(e))); }, [channel, sel]);
  if (err) return <div className="page"><h1>Analytics</h1><p className="failed">{err}</p></div>;
  if (!a) return <div className="empty">Loading…</div>;
  const hasViews = a.totals.views28d !== undefined;
  const picked = a.videos.find((v) => v.slug === a.breakdown?.slug);
  return (
    <main className="page wide">
      <div className="group">
        <h1>Analytics · {a.channel}</h1>
        <span className="mono sm">{hasViews ? 'Views from YouTube, costs from your bills' : 'Costs from your bills. Views show up about a day after a video is published.'}</span>
      </div>
      <div className="stats">
        <div className="stat"><span className="mono sm">Views, 28 days</span><b>{count(a.totals.views28d)}</b></div>
        <div className="stat"><span className="mono sm">Avg watched</span><b>{a.totals.avgViewPct !== undefined ? `${a.totals.avgViewPct}%` : '—'}</b><span className="muted" style={{fontSize: 13}}>of each video</span></div>
        <div className="stat"><span className="mono sm">Spent this month</span><b>{usd(a.totals.spentThisMonthUsd)}</b><span className="muted" style={{fontSize: 13}}>{a.totals.videosThisMonth} video{a.totals.videosThisMonth === 1 ? '' : 's'} made</span></div>
      </div>
      <section className="panel">
        <h2>Each video: how it did, and what it cost</h2>
        {a.videos.length === 0 ? <span className="muted">No videos yet.</span> : (
          <div style={{overflowX: 'auto'}}>
            <table className="t first-sticky">
              <thead><tr><th>Video</th><th className="num">Views</th><th className="num">Avg watched</th><th className="num">Cost to make</th><th className="num">Per 1k views</th></tr></thead>
              <tbody>
                {a.videos.map((v) => (
                  <tr key={v.slug} className={v.slug === a.breakdown?.slug ? 'sel' : ''} onClick={() => setSel(v.slug)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(v.slug)}>
                    <td>{v.title}</td>
                    <td className="num">{v.published ? count(v.views) : <span className="muted">Not out yet</span>}</td>
                    <td className="num">{v.avgViewPct !== undefined ? `${v.avgViewPct}%` : '–'}</td>
                    <td className="num">{usd(v.costUsd)}{v.published ? '' : ' so far'}</td>
                    <td className="num">{v.costPer1k !== undefined ? usd(v.costPer1k) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {a.breakdown ? (
        <section className="panel">
          <h2>{picked?.title ?? a.breakdown.slug}: where the money went</h2>
          {a.breakdown.lines.map((l) => (
            <div key={l.label} className="kv"><span style={{display: 'flex', flexDirection: 'column', gap: 2}}>{l.label}<span className="muted" style={{fontSize: 12}}>{l.detail}</span></span><span className="num">{usd(l.usd)}</span></div>
          ))}
        </section>
      ) : null}
      {panels?.panels.length ? (
        <section className="panel">
          <h2>Channel tools</h2>
          <div className="tabs" role="tablist">{panels.panels.map((p) => { const k = `${p.ext}/${p.id}`; const on = (tab ?? `${panels.panels[0].ext}/${panels.panels[0].id}`) === k;
            return <button key={k} role="tab" className="mono" aria-selected={on} onClick={() => setTab(k)}>{p.title}</button>; })}</div>
          {(() => { const p = panels.panels.find((x) => `${x.ext}/${x.id}` === tab) ?? panels.panels[0]; return <Panel key={`${p.ext}/${p.id}`} channel={channel} p={p} onRan={() => void loadPanels()} />; })()}
          {panels.jobs.length ? <div className="group"><span className="mono sm">Recent channel jobs</span>{panels.jobs.slice(0, 5).map((j) => (
            <div key={j.id} className="job"><div className="h"><b>{j.label}</b><span className="mono sm">{j.status}</span></div>{j.log.length ? <pre>{j.log.slice(-3).join('\n')}</pre> : null}</div>))}</div> : null}
        </section>
      ) : null}
    </main>
  );
}
