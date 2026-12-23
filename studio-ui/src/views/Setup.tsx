/**
 * Setup: settings for the studio and this computer: models per role, keys and accounts, what the studio needs
 * installed, dictation, phones and tablets. ChannelPage: one channel's instructions, YouTube, audience, example videos.
 */
import {useEffect, useRef, useState} from 'react';
import type {AiKeyInfo, ChannelSettings, HarnessSettings, Models, RemoteInfo, SetupInfo, ToolJob} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {go, href} from '../route';
import {Icon} from '../icons';
import {Storage} from '../parts/Storage';
import {ChannelStyles} from '../parts/StylePicks';
import {leadNote} from '../parts/models';
import {CATALOGUE, FIRST_PICK, joinValue, modelsOf, PROVIDERS, splitValue, type Provider} from '../../../src/agents/catalogue';
import {DICTATION_LANGS, getDictationLang, NO_SPEECH_HINT, setDictationLang, speechUsable} from '../parts/Dictation';

type Job = 'chat' | 'research' | 'story' | 'critic' | 'quick';
const ROLES: {k: Job; label: string; hint: string}[] = [
  {k: 'chat', label: 'Lead (the chat)', hint: 'The one you talk to. It runs every step. Kept for a video once it starts.'},
  {k: 'research', label: 'Research and facts', hint: 'Web search with sources'},
  {k: 'story', label: 'Story and shots', hint: 'Drafts the 3 options'},
  {k: 'critic', label: 'Second opinion', hint: 'Checks a story or shot list before you see it'},
  {k: 'quick', label: 'Quick asks', hint: 'Video names, channel drafts, talking about an idea'},
];
const SPEED = {deep: 'deepest', balanced: 'balanced', fast: 'fastest'} as const;
const providerOf = (id: Provider) => PROVIDERS.find((p) => p.id === id)!;
/** The jobs whose model is on this company (quick unset = the lead's). */
const usedBy = (m: Models, p: Provider) => [
  ...ROLES.filter((r) => splitValue(r.k === 'quick' ? m.quick ?? m.chat : m[r.k]).provider === p).map((r) => r.label),
  ...(m.images === p ? ['Images'] : []),
];

/** Company, then that company's model. `value` is the saved model value; '' = the lead's (quick asks) or nothing picked. */
function ModelPicker({label, value, onPick, sameAsLead, placeholder}: {label: string; value: string; onPick: (v: string) => void; sameAsLead?: boolean; placeholder?: boolean}) {
  const cur = value ? splitValue(value) : undefined;
  const list = cur ? modelsOf(cur.provider) : [];
  const known = cur && list.some((m) => m.id === cur.id);
  return (
    <span className="row picker">
      <select className="pill" aria-label={`${label}: company`} value={cur?.provider ?? ''} onChange={(e) => {
        const p = e.target.value as Provider | '';
        if (!p) { if (sameAsLead) onPick(''); return; }
        onPick(joinValue(p, FIRST_PICK[p]));
      }}>
        {sameAsLead ? <option value="">Same as the lead</option> : placeholder || !cur ? <option value="">Pick…</option> : null}
        {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
      </select>
      {cur ? (
        <select className="pill" aria-label={`${label}: model`} value={cur.id} onChange={(e) => onPick(joinValue(cur.provider, e.target.value))}>
          {list.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          {!known ? <option value={cur.id}>{cur.id}</option> : null}
        </select>
      ) : null}
    </span>
  );
}

const SECTIONS = [['models', 'Models and accounts'], ['computer', 'This computer'], ['storage', 'Storage'], ['dictation', 'Talk instead of type'], ['phones', 'Phones and tablets']] as const;
type Sec = typeof SECTIONS[number][0];

export function Setup({channel}: {channel?: string}) {
  const [sec, setSec] = useState<Sec>(() => (SECTIONS.find(([k]) => k === localStorage.getItem('setup-section'))?.[0] ?? 'models'));
  const {ws, toast, title} = useStudio();
  const [s, setS] = useState<ChannelSettings | null>(null);
  const [setup, setSetup] = useState<SetupInfo | null>(null);
  const [remote, setRemote] = useState<RemoteInfo | null>(null);
  const [instr, setInstr] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { title('Setup'); api.setup().then(setSetup, () => {}); api.remote().then(setRemote, () => {}); }, [title]);
  useEffect(() => { if (!channel) return; setS(null); api.settings(channel).then((x) => { setS(x); setInstr(x.instructions); }, (e) => toast(errText(e), true)); }, [channel, toast]);
  // Each change is merged into the latest saved models (not the ones from the last render), one save at a time.
  const latest = useRef<Models | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => { latest.current = s?.models ?? null; }, [s?.models]);
  const saveModels = (change: Partial<Models>) => {
    if (!channel) return;
    latest.current = {...(latest.current as Models), ...change};
    setS((x) => x && {...x, models: {...x.models, ...change}});
    queue.current = queue.current.then(async () => {
      try { const r = await api.saveModels(channel, latest.current as Models); latest.current = {...r.models, ...latest.current}; toast('Saved'); }
      catch (e) { toast(errText(e), true); api.settings(channel).then((x) => { setS(x); latest.current = x.models; }, () => {}); }
    });
  };
  // Setup's Test: one tiny ask on the job's model (ok, seconds, or why not).
  const [tests, setTests] = useState<Partial<Record<Job, {ok?: boolean; text: string}>>>({});
  const testJob = async (k: Job, value: string) => {
    if (!channel) return;
    setTests((t) => ({...t, [k]: {text: 'Testing…'}}));
    try {
      const r = await api.testModel(channel, value);
      setTests((t) => ({...t, [k]: r.ok ? {ok: true, text: `Works · answered in ${r.seconds} s`} : {ok: false, text: r.error ?? 'No answer'}}));
    } catch (e) { setTests((t) => ({...t, [k]: {ok: false, text: errText(e)}})); }
  };
  const chans = ws?.channels ?? [];
  const missing = setup?.checks.filter((c) => !c.ok && c.id !== 'claude-login') ?? [];

  return (
    <main className="page">
      <h1>Setup</h1>
      <div className="setup-wrap">
        <nav className="setup-nav" aria-label="Setup sections">
          {SECTIONS.map(([k, t]) => <a key={k} href={`#/_setup${channel ? `/${encodeURIComponent(channel)}` : ''}`} aria-current={sec === k ? 'page' : undefined} onClick={(e) => { e.preventDefault(); setSec(k); localStorage.setItem('setup-section', k); }}>{t}</a>)}
        </nav>
        <div className="setup-body">
          {!s && channel && sec === 'models' ? <section className="panel"><span className="muted"><span className="dot live" /> Loading…</span></section> : null}

      {sec === 'models' ? (<>
      {s ? (<>
        <section className="panel">
          <h2>Models for each job</h2>
          <p className="muted" style={{margin: 0}}>Pick the company, then its model. You only sign in to the companies your jobs use. A video keeps the lead it started with; new videos use the lead set here.</p>
          <div className="kv">
            <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>One model for everything<span className="muted" style={{fontSize: 12}}>Sets every job below at once</span></span>
            <ModelPicker label="One model for everything" value="" placeholder onPick={(v) => saveModels({chat: v, research: v, story: v, critic: v, quick: undefined})} />
          </div>
          {ROLES.map((r) => {
            const value = r.k === 'quick' ? s.models.quick ?? '' : s.models[r.k];
            const used = value || s.models.chat;
            const prov = splitValue(used).provider;
            const status = s.accounts[prov];
            const notReady = !/^Signed in/.test(status);
            const note = [r.k === 'chat' ? leadNote(used) : '', notReady ? `${providerOf(prov).label} is not ready: ${status}. See Accounts below.` : ''].filter(Boolean).join(' ');
            return (
              <div key={r.k} className="kv" style={{alignItems: 'flex-start'}}>
                <span style={{display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0}}>{r.label}<span className="muted" style={{fontSize: 12}}>{r.hint}</span>
                  {note ? <span className={notReady ? 'err-text' : 'muted'} style={{fontSize: 12}}>{note}</span> : null}
                  {tests[r.k] ? <span className={tests[r.k]!.ok === false ? 'err-text' : 'muted'} style={{fontSize: 12}} aria-live="polite">{tests[r.k]!.text}</span> : null}
                </span>
                <span className="row jobpick">
                  <ModelPicker label={r.label} value={value} sameAsLead={r.k === 'quick'} onPick={(v) => saveModels({[r.k]: v || undefined})} />
                  <button className="btn sm ghost" aria-label={`Test ${r.label}`} disabled={tests[r.k]?.ok === undefined && !!tests[r.k]} onClick={() => void testJob(r.k, used)}>Test</button>
                </span>
              </div>
            );
          })}
          <div className="kv">
            <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>Images<span className="muted" style={{fontSize: 12}}>Painted by the company's own image tool, on your plan</span></span>
            <select className="pill" aria-label="Images" value={s.models.images} onChange={(e) => saveModels({images: e.target.value as Models['images']})}>
              <option value="codex">ChatGPT image (Codex)</option><option value="agy">Gemini image (Antigravity)</option>
            </select>
          </div>
          <div className="kv">
            <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>Voice<span className="muted" style={{fontSize: 12}}>The channel's ElevenLabs voice; the lead offers samples when this is empty</span></span>
            <select className="pill" disabled aria-label="Voice" title="Each video's Voice step picks it"><option>{s.models.voice ? `ElevenLabs · ${s.models.voice.name ?? s.models.voice.id}` : 'Picked in each video'}</option></select>
          </div>
        </section>

        <HarnessPanel value={s.models.harness ?? undefined} onSave={(harness) => saveModels({harness})} />

        <section className="panel">
          <h2>Accounts</h2>
          <p className="muted" style={{margin: 0}}>Each company runs on your own plan by default, with no bill per message. Only the companies your jobs use need a sign-in.</p>
          {PROVIDERS.map((p) => {
            const by = usedBy(s.models, p.id);
            const head = (
              <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>
                <b style={{fontWeight: 500}}>{p.label} <span className="muted" style={{fontWeight: 400}}>· {p.company}, through {p.cli}</span></b>
                <span className="muted" style={{fontSize: 12}}>{by.length ? `Used by: ${by.join(', ')}` : 'Not used by any job: no sign-in needed'}</span>
              </span>
            );
            const body = (<>
              {p.id === 'claude' ? <ClaudeSignIn setup={setup} onChange={setSetup} bare />
                : <div className="kv"><span>Account</span><span className={/^Signed in/.test(s.accounts[p.id]) ? 'muted' : by.length ? 'err-text' : 'muted'}>{s.accounts[p.id]}</span></div>}
              <AiKeys only={p.keyId} bare />
            </>);
            return by.length ? (
              <div key={p.id} className="acct">{head}{body}</div>
            ) : (
              <details key={p.id} className="acct"><summary style={{listStyle: 'none', cursor: 'pointer'}}>{head}<span className="muted" style={{fontSize: 12}}>Set up anyway ›</span></summary>{body}</details>
            );
          })}
        </section>

        <section className="panel">
          <details>
            <summary style={{cursor: 'pointer'}}><h2 style={{display: 'inline'}}>Model details</h2> <span className="muted">· what each model is for, its API price, and which jobs use it</span></summary>
            <table className="t models-t" style={{marginTop: 12}}>
              <thead><tr><th>Model</th><th>Good for</th><th>API price per 1M tokens</th><th>Used by</th></tr></thead>
              <tbody>
                {CATALOGUE.map((m) => {
                  const by = ROLES.filter((r) => { const v = r.k === 'quick' ? s.models.quick ?? s.models.chat : s.models[r.k]; const x = splitValue(v); return x.provider === m.provider && x.id === m.id; }).map((r) => r.label);
                  return (
                    <tr key={`${m.provider}-${m.id}`} className={by.length ? 'sel' : undefined}>
                      <td><span style={{display: 'flex', flexDirection: 'column'}}>{m.label}<span className="muted" style={{fontSize: 12}}>{providerOf(m.provider).label} · {SPEED[m.speed]}</span></span></td>
                      <td>{m.note}</td>
                      <td className="mono" style={{fontSize: 12}}>{m.price ? `$${m.price.input} in · $${m.price.output} out` : m.provider === 'claude' ? 'Claude Code reports it' : 'not published'}</td>
                      <td>{by.join(', ') || <span className="muted">none</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="muted" style={{fontSize: 12}}>API prices are what the same work would cost on an API key; on your plan it is not billed per use. Model lists checked 21 Dec 2026; what your plan offers can differ, and Test tells you.</p>
          </details>
        </section>

        <section className="panel">
          <h2>Other keys</h2>
          {s.keys.map((k) => <KeyRow key={k.name} channel={channel!} name={k.name} label={k.label} set={k.set} from={k.from} onSaved={(keys) => setS({...s, keys})} />)}
          <span className="muted" style={{fontSize: 12}}>Keys stay in the channel's .env on this computer and are never shown again after you add them.</span>
        </section>
      </>) : null}
      </>) : null}

      {sec === 'computer' ? (<>
      <section className="panel">
        <h2>This computer</h2>
        {!setup ? <span className="muted">Checking…</span> : missing.length === 0 ? <span className="muted">Everything the studio needs is installed.</span> : null}
        {setup?.checks.filter((c) => c.id !== 'claude-login').map((c) => (
          <div key={c.id} className="check">
            <span className={`dot${c.ok ? '' : c.required ? ' red' : ''}`} style={{marginTop: 7}} />
            <span style={{display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0}}>
              <span>{c.label}{c.detail ? <span className="muted"> · {c.detail}</span> : null}</span>
              {!c.ok && c.fix ? <span className="muted" style={{fontSize: 13}}>{c.fix.replace(/:\s*$/, '')}{c.command ? <>: <code>{c.command}</code></> : null}</span> : null}
            </span>
          </div>
        ))}
        {setup ? <span className="mono sm" style={{overflowWrap: 'anywhere'}}>video-platform {setup.platformVersion} · {setup.workspace}</span> : null}
        <div><button className="btn sm" onClick={() => api.setup(true).then(setSetup, (e) => toast(errText(e), true))}>Check again</button></div>
      </section>
      </>) : null}

      {sec === 'storage' ? (<>
      <Storage />
      </>) : null}

      {sec === 'dictation' ? (<>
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
      </>) : null}

      {sec === 'phones' ? (<>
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
      </>) : null}
        </div>
      </div>
    </main>
  );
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

/**
 * YouTube sign-in, from the studio computer or a phone. No OAuth client yet: the one-time Google steps and an upload
 * for the client JSON. Then Sign in opens Google; on the studio computer it comes back by itself, on a phone the last
 * page does not load and its address is pasted here.
 */
function YouTubeRow({channel, y, remote, onChange}: {channel: string; y: ChannelSettings['youtube']; remote: boolean; onChange: () => void}) {
  const {toast} = useStudio();
  const [waiting, setWaiting] = useState(false);
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!waiting || y.connected) return; const t = setInterval(onChange, 3000); return () => clearInterval(t); }, [waiting, y.connected, onChange]);
  useEffect(() => { if (y.connected) setWaiting(false); }, [y.connected]);
  const status = y.connected ? `Connected${y.channelTitle ? ` · ${y.channelTitle}` : ''}` : y.client ? 'Not signed in' : 'Needs a one-time Google setup';
  const upload = async (f: File | undefined) => {
    if (!f) return;
    try { await api.youtubeClient(channel, await f.text()); toast('Google client saved on the studio computer'); onChange(); } catch (e) { toast(errText(e), true); }
  };
  const signIn = async () => {
    // open the tab first (a phone blocks a pop-up opened after an await), then point it at Google
    const tab = window.open('about:blank', '_blank');
    try { const {url} = await api.youtubeLogin(channel); if (tab) tab.location.href = url; else location.href = url; setWaiting(true); }
    catch (e) { tab?.close(); toast(errText(e), true); }
  };
  const finish = async () => {
    setBusy(true);
    try { const r = await api.youtubeFinish(channel, pasted); toast(`Signed in: ${r.channelTitle}`); setPasted(''); setWaiting(false); onChange(); }
    catch (e) { toast(errText(e), true); } finally { setBusy(false); }
  };
  return (
    <div className="group" style={{gap: 10, padding: '12px 0', borderBottom: '1px solid var(--line)'}}>
      <div className="kv" style={{border: 'none', padding: 0}}><span>YouTube account</span><span className="muted">{status}</span></div>
      {!y.client ? (
        <>
          <ol className="muted" style={{fontSize: 13, lineHeight: 1.6, margin: 0, paddingLeft: 18, overflowWrap: 'anywhere'}}>
            <li>Open the <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">Google Cloud console</a> and make a new project.</li>
            <li>Enable <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer">YouTube Data API v3</a> , <a href="https://console.cloud.google.com/apis/library/youtubeanalytics.googleapis.com" target="_blank" rel="noreferrer">YouTube Analytics API</a> and <a href="https://console.cloud.google.com/apis/library/youtubereporting.googleapis.com" target="_blank" rel="noreferrer">YouTube Reporting API</a> (impressions and click rate).</li>
            <li><a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noreferrer">Google Auth Platform</a>: External, add your Google account as a test user, then press <b>Publish app</b> (In production). Left in Testing, the sign-in expires every 7 days.</li>
            <li><a href="https://console.cloud.google.com/auth/clients/create" target="_blank" rel="noreferrer">Create a client</a> of type Desktop app and download its JSON.</li>
            <li>Upload that file here.</li>
          </ol>
          <label className="btn sm inv" style={{alignSelf: 'flex-start', cursor: 'pointer'}}>Upload client JSON<input type="file" accept=".json,application/json" hidden onChange={(e) => void upload(e.target.files?.[0])} /></label>
        </>
      ) : (
        <>
          <div className="row" style={{gap: 10, flexWrap: 'wrap'}}>
            <button className={`btn sm${y.connected ? '' : ' inv'}`} onClick={() => void signIn()}>{y.connected ? 'Sign in again' : 'Sign in to YouTube'}</button>
            <span className="muted" style={{fontSize: 13}}>Pick the Google account that owns the channel.</span>
          </div>
          {waiting && !y.connected ? (
            <div className="group" style={{gap: 8}}>
              <span className="muted" style={{fontSize: 13, lineHeight: 1.5}}>
                {remote ? 'After you allow access, Google ends on a page that does not load (it points at the studio computer). Copy that page\'s address and paste it here.'
                  : 'Finish in the Google tab: it comes back here by itself. If it ends on a page that does not load, paste that page\'s address here.'}
              </span>
              <div className="row" style={{gap: 8, flexWrap: 'wrap'}}>
                <input className="input" style={{flex: '1 1 240px', minWidth: 0}} placeholder="http://127.0.0.1:…/youtube/callback?state=…&code=…" value={pasted} onChange={(e) => setPasted(e.target.value)} aria-label="Address of the page Google ended on" />
                <button className="btn sm inv" disabled={!pasted.trim() || busy} onClick={() => void finish()}>{busy ? 'Signing in…' : 'Finish sign-in'}</button>
              </div>
            </div>
          ) : null}
          <span className="muted" style={{fontSize: 12, lineHeight: 1.5}}>Sign-in stops working after a week? Your Google app is still in Testing: open <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noreferrer">Google Auth Platform › Audience</a>, press Publish app, then sign in again here. Google shows an "unverified app" warning for your own app: choose Advanced › Continue.</span>
          <label className="muted" style={{fontSize: 12, cursor: 'pointer', alignSelf: 'flex-start'}}>Replace the Google client<input type="file" accept=".json,application/json" hidden onChange={(e) => void upload(e.target.files?.[0])} /></label>
        </>
      )}
    </div>
  );
}

/** Claude rewrites the instructions from the brief, the style guides and the YouTube channel; the owner reads, then saves. */
function RewriteBtn({channel, onText}: {channel: string; onText: (t: string) => void}) {
  const {toast} = useStudio();
  const [busy, setBusy] = useState(false);
  return <button className="btn sm" disabled={busy} onClick={async () => {
    setBusy(true);
    try { onText((await api.instructionsDraft(channel)).text); } catch (e) { toast(errText(e), true); } finally { setBusy(false); }
  }}>{busy ? 'Claude is rewriting… (about a minute)' : 'Rewrite with Claude'}</button>;
}

/** Example videos → style guides Claude reads before every video; the owner's YouTube channel too. */
function StyleRow({channel, s, onChange}: {channel: string; s: ChannelSettings; onChange: () => void}) {
  const {toast} = useStudio();
  const [url, setUrl] = useState('');
  const [up, setUp] = useState<number | null>(null);
  const [jobs, setJobs] = useState<ToolJob[]>([]);
  const mine = jobs.filter((j) => j.command.startsWith('vp style '));
  const running = mine.some((j) => j.status === 'running' || j.status === 'queued');
  const poll = useRef(0);
  const refresh = () => api.panels(channel).then((x) => setJobs(x.jobs), () => {});
  useEffect(() => { void refresh(); }, [channel]);
  useEffect(() => {
    if (!running) return;
    poll.current = window.setInterval(() => { void refresh().then(onChange); }, 3000);
    return () => clearInterval(poll.current);
  }, [running, channel]);
  const start = async (f: () => Promise<unknown>) => { try { await f(); setUrl(''); await refresh(); } catch (e) { toast(errText(e), true); } };
  const g = s.style;
  return (
    <div className="style-row">
      <h3 style={{margin: 0, fontSize: 15}}>Learn from example videos</h3>
      <p className="muted" style={{margin: 0, fontSize: 14}}>Paste a link to a video whose style you like, or upload one from this device. Claude studies its pictures, script, pace and structure and keeps a style guide that every new video reads. It describes the approach and never copies the video. The downloaded video is deleted afterwards.</p>
      <div className="row">
        <label className="sr" htmlFor="sv">Example video link</label>
        <input id="sv" className="input" style={{flex: '1 1 260px'}} placeholder="A YouTube, Instagram, TikTok, X or Vimeo link" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button className="btn sm inv" disabled={!/^https?:\/\//.test(url.trim()) || running} onClick={() => void start(() => api.studyVideo(channel, url.trim()))}>Study it</button>
        <label className={`btn sm${up !== null ? ' busy' : ''}`} aria-disabled={up !== null}>
          {up !== null ? `Uploading ${Math.round(up * 100)}%` : 'Upload a video'}
          <input type="file" accept="video/*,.mkv" className="sr" disabled={up !== null} onChange={(e) => {
            const f = e.target.files?.[0]; e.target.value = '';
            if (!f) return;
            setUp(0);
            void start(() => api.uploadStyleVideo(channel, f, setUp)).finally(() => setUp(null));
          }} />
        </label>
        <button className="btn sm" disabled={!s.youtube.connected || running} title={s.youtube.connected ? 'Reads your channel description and recent titles' : 'Connect YouTube first'}
          onClick={() => void start(() => api.readYoutubeChannel(channel))}>Read my YouTube channel</button>
      </div>
      {mine.slice(0, 3).map((j) => (
        <div key={j.id} className="muted" style={{fontSize: 13}}>
          <span className={`dot${j.status === 'running' ? ' live' : j.status === 'failed' ? ' red' : ''}`} /> {j.label}: {j.status === 'running' ? (j.log.at(-1) ?? 'starting…') : j.status === 'failed' ? `failed: ${j.log.at(-1) ?? ''}` : j.status}
        </div>
      ))}
      {g?.guides.length || g?.youtube ? (
        <div className="files">
          {g.youtube ? <a href={api.file(channel, 'style/youtube-channel.md')} target="_blank" rel="noreferrer">Your YouTube channel</a> : null}
          {g.guides.map((x) => <span key={x.id} style={{display: 'inline-flex', gap: 8, alignItems: 'center'}}><a href={api.file(channel, x.file)} target="_blank" rel="noreferrer">{x.title}{x.by ? ` · ${x.by}` : ''}</a><a className="btn sm ghost" href={href({page: 'templates', template: '_example', channel, slug: x.id})}>Make a template from it</a></span>)}
        </div>
      ) : null}
      {g?.guides.length || g?.youtube ? <span className="muted" style={{fontSize: 13}}>Then press <b>Rewrite with Claude</b> above to fold them into the instructions.</span> : null}
    </div>
  );
}

/** One channel's own settings: instructions, YouTube, audience, and the example videos it learned from. */
const CH_SECTIONS = [['profile', 'Profile and YouTube'], ['instructions', 'Instructions'], ['style', 'Style'], ['limits', 'Spending limits'], ['examples', 'Example videos'], ['folder', 'Folder']] as const;
type ChSec = typeof CH_SECTIONS[number][0];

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
      {row('lim-run', 'One go', 'The most a single voice or track may use', run, setRun, 'credits')}
      {row('lim-month', 'Each month', 'All voices, samples and tracks together', month, setMonth, 'credits')}
      <div className="kv"><span>Money limits in</span>
        <span className="seg" role="group" aria-label="Currency">{(['INR', 'USD'] as const).map((c) => <button key={c} className={`btn sm${cur === c ? ' on' : ''}`} aria-pressed={cur === c} onClick={() => setCur(c)}>{c === 'INR' ? '₹' : '$'}</button>)}</span></div>
      {row('lim-money', 'Money each month', 'Leave empty for no limit', money, setMoney, cur)}
      {row('lim-video', 'Money for one video', 'Leave empty for no limit', video, setVideo, cur)}
      <div className="row"><button className="btn sm inv" disabled={saving || !ok} onClick={() => void save()}>Save limits</button></div>
    </>
  );
}

/** One channel's own settings, with the same left menu as Setup: profile and YouTube, instructions, style, limits, example videos, folder. */
export function ChannelPage({channel}: {channel?: string}) {
  const {ws, toast, title} = useStudio();
  const [s, setS] = useState<ChannelSettings | null>(null);
  const [instr, setInstr] = useState('');
  const [saving, setSaving] = useState(false);
  const [sec, setSec] = useState<ChSec>('profile');
  const name = ws?.channels.find((c) => c.id === channel)?.name ?? channel ?? 'Channel';
  useEffect(() => { title(name); }, [title, name]);
  useEffect(() => { if (!channel) return; setS(null); api.settings(channel).then((x) => { setS(x); setInstr(x.instructions); }, (e) => toast(errText(e), true)); }, [channel, toast]);
  const reload = () => api.settings(channel!).then(setS, () => {});
  return (
    <main className="page">
      <div className="group"><h1>{name}</h1><span className="mono sm">Channel settings · every video in this channel starts from these</span></div>
      <div className="setup-wrap">
        <nav className="setup-nav" aria-label="Channel settings sections">
          {CH_SECTIONS.map(([k, t]) => <a key={k} href={`#/_channel/${encodeURIComponent(channel ?? '')}`} aria-current={sec === k ? 'page' : undefined} onClick={(e) => { e.preventDefault(); setSec(k); }}>{t}</a>)}
        </nav>
        <div className="setup-body">
          {!s ? <section className="panel"><span className="muted"><span className="dot live" /> Loading this channel…</span></section>
          : sec === 'profile' ? (
            <section className="panel">
              <h2>Profile and YouTube</h2>
              <YouTubeRow channel={channel!} y={s.youtube} remote={!!ws?.client?.remote} onChange={() => void reload()} />
              <div className="kv"><span>Audience</span><span className="muted">{[s.profile.audience.niche, s.profile.audience.level, s.profile.audience.country].filter(Boolean).join(' · ') || '—'}</span></div>
              <div className="kv"><span>Language</span><span className="muted">{s.profile.baseLanguage}</span></div>
            </section>
          ) : sec === 'instructions' ? (
            <section className="panel">
              <h2>Instructions</h2>
              <p className="muted" style={{margin: 0}}>What Claude reads before every video in this channel: voice, audience, look and rules. Saved as the channel's CLAUDE.md.</p>
              <textarea id="instr" aria-label="Channel instructions" className="input" style={{minHeight: 360, fontSize: 14}} value={instr} onChange={(e) => setInstr(e.target.value)} />
              <div className="row">
                <button className="btn sm inv" disabled={saving || instr === s.instructions} onClick={async () => {
                  setSaving(true);
                  try { await api.saveInstructions(channel!, instr); setS({...s, instructions: instr}); toast('Instructions saved'); } catch (e) { toast(errText(e), true); } finally { setSaving(false); }
                }}>Save instructions</button>
                <RewriteBtn channel={channel!} onText={(t) => { setInstr(t); toast('Claude rewrote the instructions: read them, then Save'); }} />
              </div>
            </section>
          ) : sec === 'style' ? (
            <section className="panel"><ChannelStyles key={channel} value={s.models.style} onSave={async (style) => { const r = await api.saveModels(channel!, {...s.models, style}); setS({...s, models: r.models}); toast('Saved'); }} /></section>
          ) : sec === 'limits' ? (
            <section className="panel"><Limits key={channel} s={s} onSave={async (budget) => { const r = await api.saveProfile(channel!, {...s.profile, budget}); setS({...s, profile: r.profile}); toast('Saved'); }} /></section>
          ) : sec === 'examples' ? (
            <section className="panel"><StyleRow channel={channel!} s={s} onChange={() => void reload()} /></section>
          ) : (
            <section className="panel">
              <h2>Folder</h2>
              <div className="kv"><span>On this computer</span><span className="muted" style={{overflowWrap: 'anywhere'}}>{s.root}</span></div>
              <p className="muted" style={{margin: 0, fontSize: 13}}>The channel is a git repository: its instructions, scripts and choices are saved there. Renders stay out of git.</p>
            </section>
          )}
        </div>
      </div>
    </main>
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

/**
 * The harness: the ticked steps run through it on the video's lead, which writes the options; you still pick in
 * the chat. It comes with the platform (packages/harness); a channel.yaml `cmd` for another copy is shown so it can go.
 */
const HARNESS_STEPS = [['topic', 'Topic ideas'], ['facts', 'Facts'], ['story', 'Story'], ['shots', 'Shots'], ['look', 'Look'], ['scenes', 'Scenes'], ['review', 'Review'], ['publish', 'Publish text'], ['shorts', 'Shorts picks']] as const;
function HarnessPanel({value, onSave}: {value?: HarnessSettings; onSave: (h: HarnessSettings | null) => void}) {
  const cmd = value?.cmd;
  const steps = value?.steps ?? [];
  const lead = !!value?.lead;
  const store = value?.store ?? 'local';
  const [table, setTable] = useState(store.startsWith('dynamo:') ? store.slice(7) : '');
  const save = (next: HarnessSettings['steps'], nextLead = lead, nextStore = store) => onSave(next.length || nextLead ? {...(cmd ? {cmd} : {}), steps: next, lead: nextLead, store: nextStore} : null);
  return (
    <section className="panel">
      <h2>Harness</h2>
      <p className="muted" style={{margin: 0}}>Lead tools: every video's lead also gets the harness tools (each vp call traced and checked, the channel's memory, approvals), added to its own. Ticked steps run through the harness on the video's lead; it writes the options and you still pick in the chat. Untick all to turn the harness off.</p>
      {cmd ? <div className="kv">
        <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>Uses a separate copy<span className="muted" style={{fontSize: 12, overflowWrap: 'anywhere'}}>{Array.isArray(cmd) ? cmd.join(' ') : cmd}</span></span>
        <button type="button" className="btn" onClick={() => onSave({steps, lead, store})}>Use the built-in one</button>
      </div> : null}
      <div className="kv">
        <span>Lead</span>
        <label style={{display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer'}}>
          <input type="checkbox" checked={lead} onChange={(e) => save(steps, e.target.checked)} />
          Harness tools for the lead
        </label>
      </div>
      <div className="kv">
        <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>Storage<span className="muted" style={{fontSize: 12}}>Lessons, approvals and jobs. Cloud = a DynamoDB table (table or table@region); needs AWS sign-in on this computer</span></span>
        <span className="row" style={{gap: 8}}>
          <select className="pill" aria-label="Harness storage" disabled={!(steps.length || lead)} value={store === 'local' ? 'local' : 'cloud'}
            onChange={(e) => { if (e.target.value === 'local') save(steps, lead, 'local'); else if (table.trim()) save(steps, lead, `dynamo:${table.trim()}`); else setTable(' '); }}>
            <option value="local">This computer (files)</option><option value="cloud">Cloud (DynamoDB)</option>
          </select>
          {store !== 'local' || table ? <input className="input" style={{width: 200}} aria-label="DynamoDB table" placeholder="studio-harness@ap-south-1" value={table.trim()}
            onChange={(e) => setTable(e.target.value)} onBlur={() => { if (table.trim() && `dynamo:${table.trim()}` !== store) save(steps, lead, `dynamo:${table.trim()}`); }} /> : null}
        </span>
      </div>
      <div className="kv">
        <span>Steps</span>
        <span className="row" style={{gap: 12, flexWrap: 'wrap', justifyContent: 'flex-end'}}>
          {HARNESS_STEPS.map(([k, label]) => (
            <label key={k} style={{display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer'}}>
              <input type="checkbox" checked={steps.includes(k)} onChange={(e) => save(e.target.checked ? HARNESS_STEPS.map(([x]) => x).filter((x) => x === k || steps.includes(x)) : steps.filter((x) => x !== k))} />
              {label}
            </label>
          ))}
        </span>
      </div>
    </section>
  );
}
