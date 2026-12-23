/**
 * New channel, as a conversation: the owner says (or types) what the channel is about, who it is for and what they want
 * from it; Claude drafts the name, audience and instructions; the owner edits the draft, adds example videos to learn
 * from, and makes the channel. "Fill it in myself" skips Claude. The studio makes the folder and its git repo.
 */
import {useState} from 'react';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {go} from '../route';
import {Composer} from '../parts/Composer';

export function NewChannel() {
  const {toast, reload} = useStudio();
  const [stage, setStage] = useState<'talk' | 'drafting' | 'form'>('talk');
  const [brief, setBrief] = useState('');
  const [talk, setTalk] = useState('');  // the box's text, kept while Claude drafts (and after a failed draft)
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [niche, setNiche] = useState('');
  const [level, setLevel] = useState('Curious adults');
  const [country, setCountry] = useState('');
  const [instructions, setInstructions] = useState('');
  const [examples, setExamples] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const links = examples.split(/\s+/).filter((x) => /^https?:\/\/\S+$/.test(x)).slice(0, 5);

  const draft = async (text: string) => {
    setBrief(text);
    setStage('drafting');
    try {
      const {draft: d} = await api.channelDraft(text);
      setName(d.name); setHandle(d.handle ?? ''); setNiche(d.niche); setLevel(d.level); setCountry(d.country ?? ''); setInstructions(d.instructions);
      setStage('form');
    } catch (e) { toast(errText(e), true); setTalk(text); setStage('talk'); throw e; }
  };
  const make = async () => {
    setBusy(true);
    try {
      const r = await api.createChannel({name: name.trim(), handle: handle.trim() ? (handle.trim().startsWith('@') ? handle.trim() : `@${handle.trim()}`) : undefined,
        niche: niche.trim() || undefined, level: level.trim() || undefined, country: country.trim() || undefined, instructions: instructions.trim() || undefined, brief: brief.trim() || undefined});
      // Example videos are studied in the background (its Instructions settings shows them); the channel is usable at once.
      for (const u of links) await api.studyVideo(r.id, u).catch((e) => toast(errText(e), true));
      for (const f of files) { toast(`Uploading ${f.name}…`); await api.uploadStyleVideo(r.id, f).catch((e) => toast(errText(e), true)); }
      const n = links.length + files.length;
      toast(n ? `${name} is ready. Claude is studying ${n === 1 ? 'the example video' : `${n} example videos`} (Settings, Instructions shows them).` : `${name} is ready`);
      reload();
      go(n ? {page: 'settings', section: 'instructions', channel: r.id} : {channel: r.id});
    } catch (e) { toast(errText(e), true); } finally { setBusy(false); }
  };
  const f = (id: string, label: string, v: string, set: (x: string) => void, ph?: string) => (
    <div className="field"><label className="mono sm" htmlFor={id}>{label}</label><input id={id} className="input" value={v} placeholder={ph} onChange={(e) => set(e.target.value)} /></div>
  );

  if (stage !== 'form') return (
    <main className="page new-channel" style={{maxWidth: 760}}>
      <h1>New channel</h1>
      <p className="muted" style={{margin: 0, fontSize: 16, lineHeight: 1.6}}>
        Tell me about the channel in your own words: what it is about, who it is for, and what you want it to do for them.
        Tap the mic to talk. Claude turns it into the channel's name, audience and first instructions, and you can change anything before it is made.
      </p>
      {stage === 'drafting'
        ? <div className="working"><div className="now"><span className="dot live" />Claude is drafting your channel… (about a minute)</div><p className="you" style={{alignSelf: 'stretch', maxWidth: 'none'}}>{brief}</p></div>
        : <Composer placeholder="A channel that explains how everyday machines work, for curious adults in India with no engineering background…" onSend={draft} autoFocus value={talk} onValue={setTalk} />}
      {stage === 'talk' ? <div><button className="btn sm ghost" onClick={() => setStage('form')}>Fill it in myself</button></div> : null}
    </main>
  );

  return (
    <main className="page" style={{maxWidth: 760}}>
      <h1>New channel</h1>
      {brief ? <p className="muted" style={{margin: 0}}>Claude's draft from what you said. Change anything, then make the channel.</p> : null}
      <section className="panel">
        {f('cn', 'Name', name, setName, 'Engineering explained')}
        {f('ch', 'YouTube handle (optional)', handle, setHandle, '@engineering-explained')}
        <div className="cols">
          {f('cs', 'What it explains', niche, setNiche, 'how engineered things work')}
          {f('cl', 'For whom', level, setLevel)}
          {f('cc', 'Country (2 letters, optional)', country, setCountry, 'IN')}
        </div>
        <div className="field">
          <label className="mono sm" htmlFor="ci">Channel instructions · every video starts from these</label>
          <textarea id="ci" className="input" style={{minHeight: brief ? 320 : 160}} value={instructions} onChange={(e) => setInstructions(e.target.value)}
            placeholder={'Open on a puzzle. Two wrong guesses before the answer.\nStart from the real object, then zoom inside step by step.'} />
        </div>
        <div className="field">
          <label className="mono sm" htmlFor="cx">Example videos to learn from (optional): links, one per line, or upload</label>
          <textarea id="cx" className="input" style={{minHeight: 72}} value={examples} onChange={(e) => setExamples(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" />
          <div className="row">
            <label className="btn sm">Upload videos<input type="file" accept="video/*,.mkv" multiple className="sr" onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 5)); e.target.value = ''; }} /></label>
            {files.map((f) => <span key={f.name} className="pill">{f.name} <button className="btn sm ghost" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((x) => x !== f))}>×</button></span>)}
          </div>
          {links.length + files.length ? <span className="muted" style={{fontSize: 13}}>Claude studies {links.length + files.length === 1 ? 'it' : `these ${links.length + files.length}`} after the channel is made: style, script, pace and structure, never copying them.</span> : null}
        </div>
        <div className="row">
          <button className="btn red" disabled={!name.trim() || busy} onClick={() => void make()}>{busy ? 'Making…' : 'Make the channel'}</button>
          {brief ? <button className="btn sm ghost" onClick={() => setStage('talk')}>Say it again</button> : null}
        </div>
      </section>
    </main>
  );
}
