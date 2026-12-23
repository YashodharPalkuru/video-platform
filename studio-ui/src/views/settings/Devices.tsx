/** The studio away from this computer's keyboard: a phone or tablet, and talking instead of typing. */
import {useEffect, useState} from 'react';
import type {RemoteInfo} from '../../../../src/studio/api-types';
import {api} from '../../api';
import {useStudio} from '../../App';
import {DICTATION_LANGS, getDictationLang, NO_SPEECH_HINT, setDictationLang, speechUsable} from '../../parts/Dictation';

export function DevicesSection() {
  const {toast} = useStudio();
  const [remote, setRemote] = useState<RemoteInfo | null>(null);
  useEffect(() => { api.remote().then(setRemote, () => {}); }, []);
  return (<>
      <section className="panel">
        <h2>Phones and tablets</h2>
        {!remote ? <span className="muted">…</span> : remote.mode === 'local' ? (
          <span className="muted">Only this computer can open the studio now. To use it from your phone, restart it with <code>{remote.commands.remote}</code> (Tailscale, safest) or <code>{remote.commands.lan}</code> (same Wi-Fi).</span>
        ) : remote.mode === 'tailscale' ? (
          <div className="cols"><div><div className="kv"><span>Address</span><a href={remote.url}>{remote.url}</a></div><p className="muted" style={{fontSize: 13}}>Scan with your phone's camera. It opens the studio, or, if the phone isn't on Tailscale yet, shows how to join with this account.</p>{remote.command ? <p className="muted">Publish it once: <code>{remote.command}</code></p> : null}</div>
            <div className="qr" dangerouslySetInnerHTML={{__html: remote.qr}} /></div>
        ) : (
          <div className="cols"><div>{remote.urls.map((u) => <div key={u} className="kv"><span>Wi-Fi</span><span className="muted">{u}</span></div>)}<p className="muted">Scan the code with your phone's camera to pair it.</p></div>
            {remote.qr ? <div className="qr" dangerouslySetInnerHTML={{__html: remote.qr}} /> : null}</div>
        )}
      </section>
      <section className="panel">
        <h2>Talk instead of type</h2>
        <p className="muted" style={{margin: 0}}>The mic in the message box records in this browser; this computer turns it into text with Whisper (free, offline, nothing sent to Google or Apple). The language is kept in this browser.</p>
        <div className="kv">
          <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>Dictation language<span className="muted" style={{fontSize: 12}}>{speechUsable() ? 'Turned into text on the studio computer (Whisper), not by the browser' : NO_SPEECH_HINT}</span></span>
          <select className="pill" aria-label="Dictation language" defaultValue={getDictationLang()} onChange={(e) => { setDictationLang(e.target.value); toast('Saved'); }}>
            {DICTATION_LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
          </select>
        </div>
      </section>
  </>);
}
