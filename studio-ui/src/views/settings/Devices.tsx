/** The studio away from this computer's keyboard: a phone or tablet, and talking instead of typing. */
import {useEffect, useState} from 'react';
import type {DictationEngine, RemoteInfo} from '../../../../src/studio/api-types';
import {api, type Dictation} from '../../api';
import {errText, useStudio} from '../../App';
import {NotifyPanel} from '../../parts/Notify';
import {useRoute} from '../../route';
import {DICTATION_LANGS, dictationChanged, getDictationLang, NO_SPEECH_HINT, setDictationLang, speechUsable} from '../../parts/Dictation';

export function DevicesSection() {
  const {toast} = useStudio();
  const [remote, setRemote] = useState<RemoteInfo | null>(null);
  useEffect(() => { api.remote().then(setRemote, () => {}); }, []);
  return (<>
      <section className="panel">
        <h2>Phones and tablets</h2>
        {!remote ? <span className="muted">…</span> : remote.mode === 'local' ? (
          <><p className="muted" style={{margin: 0}}>Off: only this computer can open the studio.</p>
          <details className="why"><summary>Open it on your phone</summary>Stop the studio, then start it in a terminal with one of these:
            <div className="kv"><span className="two">Anywhere<span className="muted">Through your own Tailscale network. The safest way.</span></span><code>{remote.commands.remote}</code></div>
            <div className="kv"><span className="two">At home<span className="muted">Any device on the same Wi-Fi, paired with a code.</span></span><code>{remote.commands.lan}</code></div></details></>
        ) : remote.mode === 'tailscale' ? (
          <div className="cols"><div><div className="kv"><span>Address</span><a href={remote.url}>{remote.url}</a></div><p className="muted" style={{fontSize: 13}}>Scan with your phone's camera. It opens the studio, or, if the phone isn't on Tailscale yet, shows how to join with this account.</p>{remote.command ? <p className="muted">Publish it once: <code>{remote.command}</code></p> : null}</div>
            <div className="qr" dangerouslySetInnerHTML={{__html: remote.qr}} /></div>
        ) : (
          <div className="cols"><div>{remote.urls.map((u) => <div key={u} className="kv"><span>Wi-Fi</span><span className="muted">{u}</span></div>)}<p className="muted">Scan the code with your phone's camera to pair it.</p></div>
            {remote.qr ? <div className="qr" dangerouslySetInnerHTML={{__html: remote.qr}} /> : null}</div>
        )}
      </section>
      <NotifyPanel />
      <section className="panel">
        <h2>Talk instead of type</h2>
        <p className="muted" style={{margin: 0}}>Press the mic in the message box and talk. What you choose here turns it into text.</p>
        <Engines />
        <div className="kv">
          <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>Dictation language<span className="muted" style={{fontSize: 12}}>{speechUsable() ? 'For this browser' : NO_SPEECH_HINT}</span></span>
          <select className="pill" aria-label="Dictation language" defaultValue={getDictationLang()} onChange={(e) => { setDictationLang(e.target.value); toast('Saved'); }}>
            {DICTATION_LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
          </select>
        </div>
      </section>
  </>);
}

/** ₹ and $ for a minute of talking. */
const RATE = 92.24;
const price = (e: DictationEngine) => (e.online ? `About ₹${(e.online.perMinute * RATE).toFixed(1)} ($${e.online.perMinute.toFixed(4)}) a minute. Your voice goes to ${e.online.company}.` : 'Free. Stays on the studio computer.');

/** What turns talking into text: pick one, or fetch a model first. */
function Engines() {
  const {toast} = useStudio(), {channel} = useRoute();
  const [d, setD] = useState<Dictation | null>(null);
  const getting = d?.engines.some((e) => e.downloading !== undefined);
  useEffect(() => { const load = () => { api.dictation(channel).then(setD, () => {}); }; load(); if (!getting) return; const t = setInterval(load, 1500); return () => clearInterval(t); }, [channel, getting]);
  if (!d) return <span className="muted">…</span>;
  const go = (what: 'choose' | 'download', e: DictationEngine) => api.dictationDo(what, e.id, channel).then((x) => { setD(x); dictationChanged(); if (what === 'choose') toast(`${e.label} writes what you say from now on`); }, (x) => toast(errText(x), true));
  return (
    <fieldset className="engines"><legend className="sr">Speech to text</legend>
      {d.engines.map((e) => (
        <div key={e.id} className="engine">
          <input type="radio" name="engine" id={`eng-${e.id}`} checked={e.chosen} disabled={!e.ready && !e.chosen} onChange={() => void go('choose', e)} />
          <label htmlFor={`eng-${e.id}`}><b>{e.label}</b><span className="muted">{e.about} {price(e)}</span>
            {e.failed ? <span className="bad" role="alert">{e.failed}</span> : !e.ready && !e.download ? <span className="muted">{e.fix}</span> : null}</label>
          {e.downloading !== undefined ? <span className="muted" role="status">{Math.floor(e.downloading * 100)}%</span>
            : e.download ? <button className="btn sm" onClick={() => void go('download', e)}>Download {e.mb! >= 1000 ? `${(e.mb! / 1000).toFixed(1)} GB` : `${e.mb} MB`}</button> : null}
        </div>
      ))}
    </fieldset>
  );
}
