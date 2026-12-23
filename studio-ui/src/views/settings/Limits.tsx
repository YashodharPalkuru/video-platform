/** The most this channel may spend, checked before anything paid starts. */
import {useState} from 'react';
import type {ChannelSettings} from '../../../../src/studio/api-types';
import {api} from '../../api';
import {errText, useStudio} from '../../App';
import type {ChannelSection} from './Settings';

export function LimitsSection({channel, s, setS}: ChannelSection) {
  const {toast} = useStudio();
  return <section className="panel"><Limits s={s} onSave={async (budget) => { const r = await api.saveProfile(channel, {...s.profile, budget}); setS({...s, profile: r.profile}); toast('Saved'); }} /></section>;
}

/** The caps every paid voice, sample and track is checked against before it starts (channel.yaml budget). */
function Limits({s, onSave}: {s: ChannelSettings; onSave: (b: ChannelSettings['profile']['budget']) => Promise<void>}) {
  const {toast} = useStudio();
  const b = s.profile.budget;
  const [run, setRun] = useState(String(b.perRun));
  const [month, setMonth] = useState(String(b.perMonth));
  const [cur, setCur] = useState<'USD' | 'INR'>(b.spend?.currency ?? 'INR');
  const [money, setMoney] = useState(b.spend?.perMonth ? String(b.spend.perMonth) : '');
  const [video, setVideo] = useState(b.spend?.perVideo ? String(b.spend.perVideo) : '');
  const [saving, setSaving] = useState(false);
  const whole = (x: string) => /^[1-9]\d*$/.test(x.trim()), amount = (x: string) => !x.trim() || Number(x) > 0;
  const ok = whole(run) && whole(month) && amount(money) && amount(video);
  const row = (id: string, label: string, note: string, value: string, set: (v: string) => void, unit: string) => (
    <div className="kv"><label htmlFor={id} style={{display: 'flex', flexDirection: 'column', gap: 2}}>{label}<span className="muted" style={{fontSize: 12}}>{note}</span></label>
      <span style={{display: 'flex', gap: 8, alignItems: 'center'}}><input id={id} className="pill" inputMode="decimal" style={{width: 120}} value={value} onChange={(e) => setVal(set, e.target.value)} /><span className="muted" style={{fontSize: 13, minWidth: 50}}>{unit}</span></span></div>
  );
  const setVal = (set: (v: string) => void, v: string) => set(v.replace(/[^\d.]/g, ''));
  const save = async () => {
    setSaving(true);
    try { await onSave({perRun: Number(run), perMonth: Number(month), ...(money || video ? {spend: {currency: cur, ...(money ? {perMonth: Number(money)} : {}), ...(video ? {perVideo: Number(video)} : {})}} : {})}); }
    catch (e) { toast(errText(e), true); } finally { setSaving(false); }
  };
  return (
    <>
      <h2>Spending limits</h2>
      <p className="muted" style={{margin: 0}}>Every paid voice, sample and track is checked against these before it starts. One credit is about one character: a 10-minute video needs around 9,000.</p>
      {row('lim-run', 'One voice or track', 'The most one of them may use', run, setRun, 'credits')}
      {row('lim-month', 'Each month', 'All voices, samples and tracks together', month, setMonth, 'credits')}
      <div className="kv"><span>Money limits in</span>
        <span className="seg" role="group" aria-label="Currency">{(['INR', 'USD'] as const).map((c) => <button key={c} className={`btn sm${cur === c ? ' on' : ''}`} aria-pressed={cur === c} onClick={() => setCur(c)}>{c === 'INR' ? '₹' : '$'}</button>)}</span></div>
      {row('lim-money', 'Money each month', 'Leave empty for no limit', money, setMoney, cur)}
      {row('lim-video', 'Money for one video', 'Leave empty for no limit', video, setVideo, cur)}
      <div className="row"><button className="btn sm inv" disabled={saving || !ok} onClick={() => void save()}>Save limits</button></div>
    </>
  );
}
