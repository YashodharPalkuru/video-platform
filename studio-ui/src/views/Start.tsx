/** Start page: what should the next video explain? One message starts a video; Claude takes it from there. */
import {useEffect, useState} from 'react';
import type {ChannelSettings, VideoSummary} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {Composer, modelName} from '../parts/Composer';
import {go, href} from '../route';
import {ago} from '../format';

const STARTERS = ['How does a dam hold back a lake?', "Why don't skyscrapers snap in the wind?", 'How does a submarine sink on purpose?'];

export function Start({channel}: {channel: string}) {
  const {ws, toast, reload, title} = useStudio();
  const ch = ws?.channels.find((c) => c.id === channel);
  const [settings, setSettings] = useState<ChannelSettings | null>(null);
  const [notes, setNotes] = useState('');
  const [text, setText] = useState('');
  useEffect(() => { title(undefined); api.settings(channel).then(setSettings, () => setSettings(null)); }, [channel, title]);
  const start = async (t: string) => {
    try {
      const r = await api.newVideo(channel, t, notes.trim() || undefined);
      if (r.warning) toast(r.warning, true);
      reload();
      go({channel, slug: r.slug});
    } catch (e) { toast(errText(e), true); throw e; }
  };
  const videos = ch?.videos ?? [];
  return (
    <main className="start">
      <div className="start-in">
        <div className="hero">
          <span className="mono">{ch?.name ?? channel} · new video</span>
          <h1>What should the next video explain?</h1>
          <p>Say it in your own words. I do the research and the busy work, and stop whenever a choice needs your eye.</p>
        </div>
        {ws?.claude && !ws.claude.available ? <p className="failed">Claude Code is not set up on this computer yet. <a href={href({page: 'setup', channel})}>Open Setup</a>.</p> : null}
        <Composer placeholder="Why don't jet engine turbine blades melt?" onSend={start} model={modelName(settings?.models.chat)} autoFocus value={text} onValue={setText} />
        <div className="group">
          <label className="mono" htmlFor="notes">Instructions for this video (optional)</label>
          <textarea id="notes" className="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)}
            placeholder="Adults who like how things work. Start from the real thing and zoom inside. Keep it under 90 seconds." />
        </div>
        <div className="group">
          <span className="mono">Or start from one of these</span>
          <div className="sugg">
            {STARTERS.map((s) => <button key={s} onClick={() => setText(s)}>{s}</button>)}
            <button onClick={() => void start('Suggest three topics for this channel that would make great explainers.')}>Suggest topics for my channel</button>
          </div>
        </div>
        {videos.length ? (
          <div className="recent">
            <span className="mono">Recent</span>
            {videos.slice(0, 12).map((v) => <Row key={v.slug} channel={channel} v={v} />)}
          </div>
        ) : null}
      </div>
    </main>
  );
}

const Row = ({channel, v}: {channel: string; v: VideoSummary}) => (
  <a href={href({channel, slug: v.slug})}>
    <span>{v.title}</span>
    <span className="st">
      {v.waiting ? <><span className="dot red" /><span>Waiting for you{v.now ? ` · ${v.now.toLowerCase()}` : ''}</span></>
        : v.busy ? <><span className="dot live" /><span>Claude is working</span></>
        : v.published ? <span>Published</span>
        : <span>{v.now ? `Next: ${v.now}` : 'Done'} · {ago(v.updated)}</span>}
    </span>
  </a>
);
