/** One style per shot, on the Shots step; the lead reworks the shots whose style changed. */
import {useEffect, useState} from 'react';
import type {ShotStyles} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText, useStudio} from '../App';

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
