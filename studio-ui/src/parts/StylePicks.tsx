/**
 * Style control. ChannelStyles: the channel's main style and the guests its shots may borrow (channel settings › Style).
 * ShotStylePicks: one style per shot, on the Shots step; the lead reworks the shots whose style changed.
 */
import {useEffect, useState} from 'react';
import type {ShotStyles, StyleSummary} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {href} from '../route';

type Pick = {main?: string; guests: string[]};
const usable = (s: StyleSummary) => !s.broken && !s.problems.length;
export const forVideo = (l: StyleSummary[]) => l.filter((s) => usable(s) && s.uses.includes('video')).sort((a, b) => a.title.localeCompare(b.title));

const Poster = ({id, poster}: {id: string; poster?: string}) => poster ? <img className="sp-poster" src={api.styleFile(id, poster)} alt="" loading="lazy" /> : <span className="sp-poster" />;

export function ChannelStyles({value, onSave}: {value?: Pick | null; onSave: (v: Pick | null) => Promise<void>}) {
  const {toast} = useStudio();
  const [list, setList] = useState<StyleSummary[] | null>(null);
  const [pick, setPick] = useState<Pick>({main: value?.main, guests: value?.guests ?? []});
  // Picked ones first, as saved when the page opened, so a tick does not move a card.
  const [first] = useState(value?.guests ?? []);
  const [saving, setSaving] = useState(false);
  useEffect(() => { api.styles().then((r) => setList(r.styles), (e) => toast(errText(e), true)); }, [toast]);
  const save = async (next: Pick) => {
    const before = pick;
    setPick(next); setSaving(true);
    try { await onSave(next.main || next.guests.length ? next : null); } catch (e) { setPick(before); toast(errText(e), true); } finally { setSaving(false); }
  };
  if (!list) return <span className="muted"><span className="dot live" /> Loading the styles…</span>;
  const main = list.find((s) => s.id === pick.main);
  const guests = list.filter((s) => usable(s) && s.id !== pick.main && s.uses.some((u) => u !== 'video')).sort((a, b) => Number(first.includes(b.id)) - Number(first.includes(a.id)) || a.title.localeCompare(b.title));
  return (<>
    <h2>Style</h2>
    <p className="muted" style={{margin: 0}}>New videos start in the main style. You can still pick another when you start one. <a href={href({page: 'styles'})}>See every style</a>.</p>
    <div className="kv">
      <span className="sp-main">{main ? <Poster id={main.id} poster={main.preview?.poster} /> : null}
        <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>Main style<span className="muted" style={{fontSize: 12}}>{main?.summary ?? 'The lead suggests one for each video and you pick'}</span></span></span>
      <select className="pill" aria-label="Main style" disabled={saving} value={pick.main ?? ''} onChange={(e) => { const m = e.target.value || undefined; void save({...(m ? {main: m} : {}), guests: pick.guests.filter((g) => g !== m)}); }}>
        <option value="">Suggest one per video</option>
        {forVideo(list).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
      </select>
    </div>
    <fieldset className="sp-guests" disabled={saving}>
      <legend>Guest styles <span className="muted">{pick.guests.length ? `${pick.guests.length} picked` : 'any style'}</span></legend>
      <p className="muted" style={{margin: 0, fontSize: 13}}>A single shot may borrow one of these. Pick none to allow every style.</p>
      <div className="sp-grid">
        {guests.map((s) => (
          <label key={s.id} className={`sp-card${pick.guests.includes(s.id) ? ' on' : ''}`}>
            <Poster id={s.id} poster={s.preview?.poster} />
            <span className="row" style={{gap: 8, flexWrap: 'nowrap'}}><input type="checkbox" checked={pick.guests.includes(s.id)}
              onChange={(e) => void save({...pick, guests: e.target.checked ? [...pick.guests, s.id] : pick.guests.filter((g) => g !== s.id)})} /><b>{s.title}</b></span>
          </label>
        ))}
      </div>
    </fieldset>
  </>);
}

export function ShotStylePicks({channel, slug, updated, busy, onSaved}: {channel: string; slug: string; updated: number; busy: boolean; onSaved: () => void}) {
  const {toast} = useStudio();
  const [d, setD] = useState<ShotStyles | null>(null);
  const [why, setWhy] = useState('');
  const [now, setNow] = useState<ShotStyles | null>(null);
  const [changes, setChanges] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => { api.shotStyles(channel, slug).then((x) => { setD(x); setWhy(''); }, (e) => { setD(null); setWhy(errText(e)); }); }, [channel, slug, updated]);
  const n = Object.keys(changes).length;
  // What the picks would do (too many guests, too short a guest): said before saving.
  useEffect(() => {
    if (!n) { setNow(null); return; }
    let on = true;
    api.setShotStyles(channel, slug, changes, true).then((x) => { if (on) setNow(x); }, () => { if (on) setNow(null); });
    return () => { on = false; };
  }, [channel, slug, changes, n]);
  if (!d) return why ? <div className="job"><b>Styles, shot by shot</b><span className="muted" style={{fontSize: 13}}>{why[0].toUpperCase() + why.slice(1)}</span></div> : null;
  const set = (id: string, was: string | undefined, to: string) => setChanges((c) => { const next = {...c}; if ((was ?? '') === to) delete next[id]; else next[id] = to || null; return next; });
  const save = async () => {
    setSaving(true);
    try { const r = await api.setShotStyles(channel, slug, changes); setChanges({}); setD(r); toast(r.warning ? `Saved, but the lead could not start: ${r.warning}` : 'Saved. The lead is reworking those shots', !!r.warning); onSaved(); }
    catch (e) { toast(errText(e), true); } finally { setSaving(false); }
  };
  const guests = d.shots.filter((s) => s.style).length, own = d.styles.filter((s) => s.channel), other = d.styles.filter((s) => !s.channel);
  const say = now ?? d;
  return (
    <details className="job sp-shots">
      <summary><b>Styles, shot by shot</b><span className="muted" style={{fontSize: 13}}>{d.base.title}{guests ? ` · ${guests} guest shot${guests === 1 ? '' : 's'}` : ' for every shot'}</span></summary>
      <ol>
        {d.shots.map((s) => {
          const val = s.id in changes ? changes[s.id] ?? '' : s.style ?? '';
          return (
            <li key={s.id} className={s.id in changes ? 'changed' : undefined}>
              <span className="mono sm">{String(s.n).padStart(2, '0')}</span>
              <span className="sp-line">{s.line}</span>
              <select className="pill" aria-label={`Style of shot ${s.n}`} value={val} disabled={saving} onChange={(e) => set(s.id, s.style, e.target.value)}>
                <option value="">{d.base.title} (the video's)</option>
                {own.length ? <optgroup label="This channel's guests">{own.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</optgroup> : null}
                <optgroup label={own.length ? 'Other styles' : 'Guest styles'}>{other.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</optgroup>
                {val && !d.styles.some((x) => x.id === val) ? <option value={val}>{val}</option> : null}
              </select>
            </li>
          );
        })}
      </ol>
      {[...say.problems, ...say.advice].length ? <div className="sp-advice" role="status"><b>Good to know</b><ul>{[...say.problems, ...say.advice].map((a) => <li key={a}>{a}</li>)}</ul></div> : null}
      {n ? (
        <div className="sp-save">
          <span className="muted" style={{fontSize: 13}}>{busy ? 'The lead is answering. Save when it has finished.' : 'The words stay. The lead reworks these shots, and tells you what must be painted or rendered again.'}</span>
          <div className="row"><button className="btn sm inv" disabled={saving || busy} onClick={() => void save()}>Save {n} change{n === 1 ? '' : 's'}</button>
            <button className="btn sm ghost" disabled={saving} onClick={() => setChanges({})}>Cancel</button></div>
        </div>) : null}
    </details>
  );
}
