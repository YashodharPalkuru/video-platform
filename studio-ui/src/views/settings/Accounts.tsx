/** Every sign-in and key in one place: the AI companies (whole studio), and the channel's voice key. */
import {useEffect, useState} from 'react';
import type {AiKeyInfo, ChannelSettings, SetupInfo} from '../../../../src/studio/api-types';
import {PROVIDERS} from '../../../../src/agents/catalogue';
import {api} from '../../api';
import {errText, useStudio} from '../../App';
import {usedBy} from './Models';
import type {StudioSection} from './Settings';

export function AccountsSection({channel, name, s, setS}: StudioSection) {
  const [setup, setSetup] = useState<SetupInfo | null>(null);
  useEffect(() => { api.setup().then(setSetup, () => {}); }, []);
  return (<>
        <section className="panel">
          <h2>AI accounts</h2>
          <p className="muted" style={{margin: 0}}>Each company runs on your own plan by default, with no bill per message. Only the companies your jobs use need a sign-in. YouTube is signed in per channel, under Profile.</p>
          {PROVIDERS.map((p) => {
            const by = s ? usedBy(s.models, p.id) : [];
            const head = (
              <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>
                <b style={{fontWeight: 500}}>{p.label} <span className="muted" style={{fontWeight: 400}}>· {p.company}, through {p.cli}</span></b>
                <span className="muted" style={{fontSize: 12}}>{by.length ? `Used by: ${by.join(', ')}` : 'Not used by any job: no sign-in needed'}</span>
              </span>
            );
            const body = (<>
              {p.id === 'claude' ? <ClaudeSignIn setup={setup} onChange={setSetup} bare />
                : <div className="kv"><span>Account</span><span className={/^Signed in/.test(s?.accounts[p.id] ?? '') ? 'muted' : by.length ? 'err-text' : 'muted'}>{s?.accounts[p.id] ?? 'Shown once you have a channel'}</span></div>}
              <AiKeys only={p.keyId} bare />
            </>);
            return by.length ? (
              <div key={p.id} className="acct">{head}{body}</div>
            ) : (
              <details key={p.id} className="acct"><summary style={{listStyle: 'none', cursor: 'pointer'}}>{head}<span className="muted" style={{fontSize: 12}}>Set up anyway ›</span></summary>{body}</details>
            );
          })}
        </section>
        {s && channel ? <section className="panel">
          <h2>Voice and other keys</h2>
          <p className="muted" style={{margin: 0}}>For {name}. Each channel has its own; they stay on this computer and are never shown again after you add them.</p>
          {s.keys.map((k) => <KeyRow key={k.name} channel={channel} name={k.name} label={k.label} set={k.set} from={k.from} onSaved={(keys) => setS({...s, keys})} />)}
        </section> : null}
  </>);
}

function KeyRow({channel, name, label, set, from, onSaved}: {channel: string; name: string; label: string; set: boolean; from?: string; onSaved: (k: ChannelSettings['keys']) => void}) {
  const {toast} = useStudio();
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState('');
  return (
    <div className="kv">
      <span>{label}</span>
      {open ? (
        <span className="row">
          <input className="input" type="password" autoComplete="off" aria-label={label} value={val} onChange={(e) => setVal(e.target.value)} style={{width: 240}} />
          <button className="btn sm inv" disabled={!val.trim()} onClick={async () => { try { const r = await api.setKey(channel, name, val.trim()); onSaved(r.keys); setOpen(false); setVal(''); toast('Key saved'); } catch (e) { toast(errText(e), true); } }}>Save</button>
          <button className="btn sm ghost" onClick={() => { setOpen(false); setVal(''); }}>Cancel</button>
        </span>
      ) : (
        <span className="row"><span className="muted">{set ? `Key added${from === 'shell' ? ' (from your shell)' : ''}` : 'Not added'}</span><button className="btn sm" onClick={() => setOpen(true)}>{set ? 'Replace' : 'Add key'}</button></span>
      )}
    </div>
  );
}

/** Plan or API key for Claude, ChatGPT and Gemini, for the whole studio. The plan is the default: no bill per use. */
function AiKeys({only, bare}: {only?: AiKeyInfo['id']; bare?: boolean} = {}) {
  const {toast} = useStudio();
  const [list, setList] = useState<AiKeyInfo[] | null>(null);
  const [open, setOpen] = useState<AiKeyInfo['id'] | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.aiKeys().then((r) => setList(r.providers), (e) => toast(errText(e), true)); }, [toast]);
  const save = async (p: AiKeyInfo, mode: AiKeyInfo['mode'], k?: string) => {
    if (mode === 'key' && !p.keySet && !k) { setOpen(p.id); return; }
    setBusy(true);
    try { setList((await api.setAiKey(p.id, mode, k)).providers); setOpen(null); setKey(''); toast(mode === 'key' ? `${p.label} now runs on your API key` : `${p.label} back on your plan`); }
    catch (e) { toast(errText(e), true); }
    setBusy(false);
  };
  const forget = async (p: AiKeyInfo) => {
    if (!confirm(`Forget the ${p.label} API key? ${p.label} goes back to your plan.`)) return;
    try { setList((await api.removeAiKey(p.id)).providers); } catch (e) { toast(errText(e), true); }
  };
  const Wrap = bare ? 'div' : 'section';
  return (
    <Wrap className={bare ? undefined : 'panel'} style={bare ? {display: 'flex', flexDirection: 'column', gap: 8} : undefined}>
      {bare ? null : <><h2>Plan or API key</h2>
      <p className="muted" style={{margin: 0}}>Each AI runs on your own plan by default, with no bill per message. Choose API key to run it on a key instead: you pay the company for every use, and long video chats add up.</p></>}
      {!list ? <span className="muted">Checking…</span> : list.filter((p) => !only || p.id === only).map((p) => (
        <div key={p.id} style={{display: 'flex', flexDirection: 'column', gap: 8}}>
          <div className="kv">
            <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>{p.label}<span className="muted" style={{fontSize: 12}}>{p.mode === 'key' ? 'API key · billed per use' : p.plan}{p.keySet && p.mode === 'plan' ? ' · a key is saved' : ''}</span></span>
            <span style={{display: 'flex', gap: 6, alignItems: 'center'}}>
              <span className="seg" role="group" aria-label={`${p.label}: plan or API key`}>
                <button className={`btn sm${p.mode === 'plan' ? ' on' : ''}`} aria-pressed={p.mode === 'plan'} disabled={busy} onClick={() => p.mode !== 'plan' && save(p, 'plan')}>Your plan</button>
                <button className={`btn sm${p.mode === 'key' ? ' on' : ''}`} aria-pressed={p.mode === 'key'} disabled={busy} onClick={() => p.mode !== 'key' && save(p, 'key')}>API key</button>
              </span>
              {p.keySet ? <button className="btn sm ghost" onClick={() => setOpen(open === p.id ? null : p.id)}>Change key</button> : null}
              {p.keySet ? <button className="btn sm ghost" onClick={() => forget(p)}>Forget</button> : null}
            </span>
          </div>
          {open === p.id ? (
            <form className="row" style={{display: 'flex', gap: 8, flexWrap: 'wrap'}} onSubmit={(e) => { e.preventDefault(); save(p, 'key', key); }}>
              <input className="pill" type="password" autoComplete="off" spellCheck={false} placeholder={`Paste your ${p.label} API key`} value={key} onChange={(e) => setKey(e.target.value)} style={{flex: 1, minWidth: 220}} />
              <button className="btn sm" disabled={busy || key.trim().length < 20}>Save and use it</button>
              <a className="muted" style={{fontSize: 12, alignSelf: 'center'}} href={p.console} target="_blank" rel="noreferrer">Get a key</a>
            </form>
          ) : null}
        </div>
      ))}
      {bare ? null : <span className="muted" style={{fontSize: 12}}>Keys stay in this workspace's .studio/keys.env on the studio computer, readable only by you, and are never shown again.</span>}
    </Wrap>
  );
}

/** Claude, for the whole studio (not per channel): Claude Code's own sign-in, on your Claude plan. */
function ClaudeSignIn({setup, onChange, bare}: {setup: SetupInfo | null; onChange: (s: SetupInfo) => void; bare?: boolean}) {
  const {toast} = useStudio();
  const [waiting, setWaiting] = useState(false);
  const inst = setup?.checks.find((c) => c.id === 'claude');
  const login = setup?.checks.find((c) => c.id === 'claude-login');
  const signIn = async () => {
    try {
      const r = await api.claudeLogin();
      if (r.signedIn) { onChange(await api.setup(true)); return; }
      setWaiting(true);
      for (let i = 0; i < 60; i++) { await new Promise((ok) => setTimeout(ok, 4000)); const st = await api.setup(true); if (st.checks.find((c) => c.id === 'claude-login')?.ok) { onChange(st); toast('Signed in to Claude'); break; } }
    } catch (e) { toast(errText(e), true); }
    setWaiting(false);
  };
  const row = (
      <div className="kv">
        <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>Claude account<span className="muted" style={{fontSize: 12}}>{!setup ? 'Checking…' : !inst?.ok ? 'Claude Code is not installed: press Install everything on the studio setup page' : login?.ok ? login.detail : waiting ? 'A Terminal window opened on the studio computer: sign in in the browser it opens' : 'Not signed in'}</span></span>
        {setup && inst?.ok && !login?.ok ? <button className="btn sm" disabled={waiting} onClick={signIn}>{waiting ? 'Waiting for sign-in…' : 'Sign in to Claude'}</button> : setup && login?.ok ? <span className="muted">Signed in</span> : null}
      </div>);
  if (bare) return row;
  return (
    <section className="panel">
      <h2>Claude</h2>
      <p className="muted" style={{margin: 0}}>The studio runs Claude Code with your Claude plan, so there is no per-message bill.</p>
      {row}
    </section>
  );
}
