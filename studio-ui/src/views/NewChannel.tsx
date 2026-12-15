/** New channel: a name, who it is for, and its instructions (the channel's CLAUDE.md). The studio makes the folder and its git repo. */
import {useState} from 'react';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {go} from '../route';

export function NewChannel() {
  const {toast, reload} = useStudio();
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [niche, setNiche] = useState('');
  const [level, setLevel] = useState('Curious adults');
  const [country, setCountry] = useState('');
  const [instructions, setInstructions] = useState('');
  const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true);
    try {
      const r = await api.createChannel({name: name.trim(), handle: handle.trim() ? (handle.trim().startsWith('@') ? handle.trim() : `@${handle.trim()}`) : undefined,
        niche: niche.trim() || undefined, level: level.trim() || undefined, country: country.trim() || undefined, instructions: instructions.trim() || undefined});
      toast(`${name} is ready`);
      reload();
      go({channel: r.id});
    } catch (e) { toast(errText(e), true); } finally { setBusy(false); }
  };
  const f = (id: string, label: string, v: string, set: (x: string) => void, ph?: string) => (
    <div className="field"><label className="mono sm" htmlFor={id}>{label}</label><input id={id} className="input" value={v} placeholder={ph} onChange={(e) => set(e.target.value)} /></div>
  );
  return (
    <main className="page" style={{maxWidth: 760}}>
      <h1>New channel</h1>
      <section className="panel">
        {f('cn', 'Name', name, setName, 'Engineering explained')}
        {f('ch', 'YouTube handle (optional)', handle, setHandle, '@engineering-explained')}
        <div className="cols">
          {f('cs', 'What it explains', niche, setNiche, 'how engineered things work')}
          {f('cl', 'For whom', level, setLevel)}
          {f('cc', 'Country (2 letters, optional)', country, setCountry, 'IN')}
        </div>
        <div className="field">
          <label className="mono sm" htmlFor="ci">Channel instructions (optional) · every video starts from these</label>
          <textarea id="ci" className="input" style={{minHeight: 160}} value={instructions} onChange={(e) => setInstructions(e.target.value)}
            placeholder={'Open on a puzzle. Two wrong guesses before the answer.\nStart from the real object, then zoom inside step by step.'} />
        </div>
        <div><button className="btn red" disabled={!name.trim() || busy} onClick={() => void make()}>{busy ? 'Making…' : 'Make the channel'}</button></div>
      </section>
    </main>
  );
}
