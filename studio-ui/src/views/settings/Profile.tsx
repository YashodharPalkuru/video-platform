/** Who the channel is: its YouTube account, audience, language and folder. */
import {useEffect, useState} from 'react';
import type {ChannelSettings, YouTubeAccount} from '../../../../src/studio/api-types';
import {api} from '../../api';
import {errText, useStudio} from '../../App';
import type {ChannelSection} from './Settings';

const LANG: Record<string, string> = {en: 'English', te: 'Telugu', hi: 'Hindi'};
export function ProfileSection({channel, s, reload}: ChannelSection) {
  const {ws} = useStudio();
  return (
    <section className="panel">
      <h2>Profile</h2>
      <YouTubeRow channel={channel} y={s.youtube} remote={!!ws?.client?.remote} onChange={reload} />
      <div className="kv"><span>Audience</span><span className="muted">{[s.profile.audience.niche, s.profile.audience.level, s.profile.audience.country].filter(Boolean).join(', ') || 'Not set'}</span></div>
      <div className="kv"><span>Language</span><span className="muted">{LANG[s.profile.baseLanguage] ?? s.profile.baseLanguage}</span></div>
      <div className="kv"><span className="two">Folder<span className="muted">Instructions, scripts and choices are kept here with their history; finished video files are not</span></span><span className="muted" style={{overflowWrap: 'anywhere'}}>{s.root}</span></div>
    </section>
  );
}

/**
 * YouTube sign-in, from the studio computer or a phone. No OAuth client yet: the one-time Google steps and an upload
 * for the client JSON. Then Sign in opens Google; on the studio computer it comes back by itself, on a phone the last
 * page does not load and its address is pasted here. Connected: which YouTube channel, asked from YouTube itself.
 */
function YouTubeRow({channel, y, remote, onChange}: {channel: string; y: ChannelSettings['youtube']; remote: boolean; onChange: () => void}) {
  const {toast} = useStudio();
  const [waiting, setWaiting] = useState(false);
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState<{account?: YouTubeAccount; error?: string}>({});
  // a new sign-in has a new time, so a switch from one channel to another also ends the wait
  useEffect(() => { if (!waiting) return; const t = setInterval(onChange, 3000); return () => clearInterval(t); }, [waiting, onChange]);
  useEffect(() => { setWaiting(false); }, [y.signedInAt]);
  useEffect(() => {
    let on = true;
    setLive({});
    if (y.connected && y.client) api.youtubeAccount(channel).then((account) => on && setLive({account}), (e) => on && setLive({error: errText(e)}));
    return () => { on = false; };
  }, [channel, y.connected, y.client, y.signedInAt]);
  const account = live.account ?? y.account;
  const status = y.connected ? (live.error ? 'Needs attention' : 'Connected') : y.client ? 'Not signed in' : 'Not connected';
  const upload = async (f: File | undefined) => {
    if (!f) return;
    try { await api.youtubeClient(channel, await f.text()); toast('Google client saved on the studio computer'); onChange(); } catch (e) { toast(errText(e), true); }
  };
  const signOut = async () => {
    if (!confirm(`Sign out of ${account?.title ?? 'YouTube'}? Uploads and numbers stop until you sign in again. Nothing on YouTube changes.`)) return;
    try { await api.youtubeSignOut(channel); setWaiting(false); toast('Signed out of YouTube'); onChange(); } catch (e) { toast(errText(e), true); }
  };
  const signIn = async (change: boolean) => {
    if (change && !confirm('Switch to another YouTube channel? New uploads, comments and numbers will use the one you pick. Videos already on YouTube stay where they are.')) return;
    // open the tab first (a phone blocks a pop-up opened after an await), then point it at Google
    const tab = window.open('about:blank', '_blank');
    try { const {url} = await api.youtubeLogin(channel, change); if (tab) tab.location.href = url; else location.href = url; setWaiting(true); }
    catch (e) { tab?.close(); toast(errText(e), true); }
  };
  const finish = async () => {
    setBusy(true);
    try { const r = await api.youtubeFinish(channel, pasted); toast(`Signed in to ${r.title}${r.handle ? ` (${r.handle})` : ''}`); setPasted(''); setWaiting(false); onChange(); }
    catch (e) { toast(errText(e), true); } finally { setBusy(false); }
  };
  return (
    <div className="group" style={{gap: 10, padding: '12px 0', borderBottom: '1px solid var(--line)'}}>
      <div className="kv" style={{border: 'none', padding: 0}}><span>YouTube account</span><span className="muted">{status}</span></div>
      {y.connected ? (
        <div className="group" style={{gap: 6}}>
          {account ? (
            <div className="row" style={{gap: 12}} data-youtube-account={account.id}>
              {account.picture ? <img src={account.picture} alt="" width={44} height={44} referrerPolicy="no-referrer" style={{borderRadius: '50%', flex: 'none'}} /> : null}
              <div className="group" style={{gap: 2, minWidth: 0, overflowWrap: 'anywhere'}}>
                <b>{account.title}</b>
                <a href={`https://www.youtube.com/channel/${account.id}`} target="_blank" rel="noreferrer" style={{fontSize: 13}}>{account.handle ?? account.id} · Open on YouTube</a>
              </div>
            </div>
          ) : null}
          <span className="muted" style={{fontSize: 13}} role="status">{live.error ? `YouTube could not confirm this sign-in: ${live.error}` : live.account ? 'Confirmed with YouTube just now. Uploads go to this channel.' : 'Checking with YouTube…'}</span>
        </div>
      ) : y.lockedTo && y.client ? <span className="muted" style={{fontSize: 13, overflowWrap: 'anywhere'}}>Only accepts <a href={`https://www.youtube.com/channel/${y.lockedTo}`} target="_blank" rel="noreferrer">this YouTube channel</a>. To use another one, press Switch channel.</span> : null}
      {!y.client ? (
        <details className="why"><summary>Connect YouTube</summary>
          <span>Once, about 10 minutes, free: Google wants you to make your own key for the studio.</span>
          <ol className="muted" style={{fontSize: 13, lineHeight: 1.6, margin: 0, paddingLeft: 18, overflowWrap: 'anywhere'}}>
            <li>Open the <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">Google Cloud console</a> and make a new project.</li>
            <li>Enable <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer">YouTube Data API v3</a> , <a href="https://console.cloud.google.com/apis/library/youtubeanalytics.googleapis.com" target="_blank" rel="noreferrer">YouTube Analytics API</a> and <a href="https://console.cloud.google.com/apis/library/youtubereporting.googleapis.com" target="_blank" rel="noreferrer">YouTube Reporting API</a> (impressions and click rate).</li>
            <li><a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noreferrer">Google Auth Platform</a>: External, add your Google account as a test user, then press <b>Publish app</b> (In production). Left in Testing, the sign-in expires every 7 days.</li>
            <li><a href="https://console.cloud.google.com/auth/clients/create" target="_blank" rel="noreferrer">Create a client</a> of type Desktop app and download its JSON.</li>
            <li>Upload that file here.</li>
          </ol>
          <label className="btn sm inv" style={{alignSelf: 'flex-start', cursor: 'pointer'}}>Upload client JSON<input type="file" accept=".json,application/json" hidden onChange={(e) => void upload(e.target.files?.[0])} /></label>
        </details>
      ) : (
        <>
          <div className="row" style={{gap: 10, flexWrap: 'wrap'}}>
            {!y.connected || live.error ? <button className="btn sm inv" onClick={() => void signIn(false)}>{y.connected ? 'Sign in again' : 'Sign in to YouTube'}</button> : null}
            {y.connected || y.lockedTo ? <button className="btn sm" onClick={() => void signIn(true)}>Switch channel</button> : null}
            {y.connected ? <button className="btn sm ghost" onClick={() => void signOut()}>Sign out</button> : null}
            <span className="muted" style={{fontSize: 13}}>In Google, pick the account that owns the channel, then the channel itself if it asks.</span>
          </div>
          {waiting ? (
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
