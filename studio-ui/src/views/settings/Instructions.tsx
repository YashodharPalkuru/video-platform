/** What every video of the channel reads first: its instructions, and the example videos they learned from. */
import {useEffect, useRef, useState} from 'react';
import type {ChannelSettings, ToolJob} from '../../../../src/studio/api-types';
import {api} from '../../api';
import {errText, useStudio} from '../../App';
import {href} from '../../route';
import type {ChannelSection} from './Settings';

export function InstructionsSection({channel, s, setS, reload}: ChannelSection) {
  const {toast} = useStudio();
  const [instr, setInstr] = useState(s.instructions);
  const [saving, setSaving] = useState(false);
  return (<>
            <section className="panel">
              <h2>Instructions</h2>
              <p className="muted" style={{margin: 0}}>What Claude reads before every video in this channel: voice, audience, look and rules.</p>
              <textarea id="instr" aria-label="Channel instructions" placeholder="Who watches, how the narrator talks, what every video must do, what to avoid. Rewrite with Claude writes a first draft for you." className="input" style={{minHeight: 360, fontSize: 14}} value={instr} onChange={(e) => setInstr(e.target.value)} />
              <div className="row">
                <button className="btn sm inv" disabled={saving || instr === s.instructions} onClick={async () => {
                  setSaving(true);
                  try { await api.saveInstructions(channel, instr); setS({...s, instructions: instr}); toast('Instructions saved'); } catch (e) { toast(errText(e), true); } finally { setSaving(false); }
                }}>Save instructions</button>
                <RewriteBtn channel={channel} onText={(t) => { setInstr(t); toast('Claude rewrote the instructions: read them, then Save'); }} />
              </div>
            </section>
            <section className="panel"><StyleRow channel={channel} s={s} onChange={reload} /></section>
  </>);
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
      <h2>Learn from example videos</h2>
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
