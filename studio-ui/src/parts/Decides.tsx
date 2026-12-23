/**
 * What a template decides, one line per choice, each changeable where it stands: on a new video (for that video), on a
 * template (for every video after) and on a video already started. "Ask me" = not decided: the lead offers a pick.
 */
import {useEffect, useState} from 'react';
import {CHOICES, choicesFrom, matters, NO_MUSIC, type ChoiceKey, type Choices} from '../../../src/templates/choices';
import type {LibraryView, LibraryVoice} from '../../../src/studio/api-types';
import {api} from '../api';
import {href} from '../route';

/** The changes as lines, the way the header writes them; null = ask me. */
export type Changes = Partial<Record<ChoiceKey, string | null>>;
export const withChanges = (c: Choices, ch: Changes): Choices => {
  const out = {...c, ...choicesFrom(ch)} as Record<string, unknown>;
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out as Choices;
};
const line = (c: Choices, k: ChoiceKey) => { const v = c[k]; return v === undefined ? '' : (CHOICES[k].write as (x: unknown) => string)(v); };

export const useLibrary = (channel?: string) => {
  const [lib, setLib] = useState<LibraryView | null>(null);
  useEffect(() => { api.library(channel).then(setLib, () => setLib(null)); }, [channel]);
  return lib;
};
const GROUPS: [LibraryVoice['from'], string][] = [['narrator', "The channel's narrator"], ['channel', "The channel's voices"], ['catalogue', 'More voices']];
const LANG: Record<string, string> = {en: 'English', te: 'Telugu', hi: 'Hindi'};

export function Decides({choices, lib, onChange, disabled, wide}: {choices: Choices; lib: LibraryView; onChange: (k: ChoiceKey, v: string | null) => void; disabled?: boolean; wide?: boolean}) {
  const [guests, setGuests] = useState(false);
  const [brief, setBrief] = useState<string | null>(null);
  const one = (k: ChoiceKey, options: {id: string; title: string}[]) => (
    <Row key={k} name={CHOICES[k].name}>
      <select className="pill" aria-label={CHOICES[k].name} disabled={disabled} value={line(choices, k)} onChange={(e) => onChange(k, e.target.value || null)}>
        <option value="">Ask me</option>
        {options.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
      </select>
    </Row>
  );
  const voice = choices.voice;
  const chosen = choices.guests ?? [];
  const music = choices.music;
  return (
    <div className={`decides${wide ? ' wide' : ''}`}>
      {one('format', lib.formats)}
      {one('style', lib.styles.filter((s) => s.uses?.includes('video')).sort((a, b) => a.title.localeCompare(b.title)))}
      <Row name={CHOICES.guests.name}>
        <button type="button" className="pill" disabled={disabled} aria-expanded={guests} onClick={() => setGuests(!guests)}>{chosen.length ? `${chosen.length} picked` : 'Any style'}</button>
      </Row>
      {guests ? <fieldset className="decides-more" disabled={disabled}><legend className="muted">A single shot may borrow one of these. Pick none to allow every style.</legend>
        {lib.styles.filter((s) => s.id !== choices.style && s.uses?.some((u) => u !== 'video')).sort((a, b) => a.title.localeCompare(b.title)).map((s) => (
          <label key={s.id}><input type="checkbox" checked={chosen.includes(s.id)} onChange={(e) => { const next = e.target.checked ? [...chosen, s.id] : chosen.filter((x) => x !== s.id); onChange('guests', next.join(', ') || 'all'); }} /> {s.title}</label>
        ))}</fieldset> : null}
      {one('host', lib.hosts)}
      {matters(choices, 'plan') ? one('plan', lib.plans) : null}
      <Row name={CHOICES.voice.name} note={voice ? 'Paid: you approve the cost before it is made' : undefined}>
        <select className="pill" aria-label="Voice" disabled={disabled} value={voice?.id ?? ''} onChange={(e) => { const v = lib.voices.find((x) => x.id === e.target.value); onChange('voice', v ? `${v.id} ${v.name}` : null); }}>
          <option value="">Ask me</option>
          {voice && !lib.voices.some((v) => v.id === voice.id) ? <option value={voice.id}>{voice.name ?? voice.id}</option> : null}
          {GROUPS.map(([from, name]) => { const l = lib.voices.filter((v) => v.from === from); return l.length ? <optgroup key={from} label={name}>{l.map((v) => <option key={v.id} value={v.id}>{v.name}{v.lang ? ` · ${LANG[v.lang] ?? v.lang}` : ''}</option>)}</optgroup> : null; })}
        </select>
      </Row>
      <Row name={CHOICES.music.name} note={music && music !== NO_MUSIC && brief === null ? music : undefined}>
        <select className="pill" aria-label="Music" disabled={disabled} value={brief !== null ? 'write' : !music ? '' : music === NO_MUSIC ? NO_MUSIC : 'brief'} onChange={(e) => {
          const v = e.target.value;
          if (v === 'write') setBrief(music && music !== NO_MUSIC ? music : ''); else if (v !== 'brief') { setBrief(null); onChange('music', v || null); }
        }}>
          <option value="">Ask me</option>
          {music && music !== NO_MUSIC ? <option value="brief">The lead finds a track like this</option> : null}
          <option value={NO_MUSIC}>No music</option>
          <option value="write">Describe it…</option>
        </select>
      </Row>
      {brief !== null ? <form className="decides-more" onSubmit={(e) => { e.preventDefault(); if (brief.trim()) { onChange('music', brief.trim()); setBrief(null); } }}>
        <input className="input" autoFocus aria-label="Describe the music" placeholder="calm, curious, light plucks, no drums" value={brief} onChange={(e) => setBrief(e.target.value)} />
        <button className="btn sm inv" disabled={!brief.trim()}>Use it</button><button type="button" className="btn sm ghost" onClick={() => setBrief(null)}>Cancel</button></form> : null}
    </div>
  );
}
const Row = ({name, note, children}: {name: string; note?: string; children: React.ReactNode}) => (
  <div className="decides-row"><span className="mono sm">{name}</span><div>{children}{note ? <span className="muted">{note}</span> : null}</div></div>
);

/** On a video: what its template decided, and a change for this video only. */
export function VideoTemplateBox({channel, slug, updated, onSaved, toast}: {channel: string; slug: string; updated: number; onSaved: () => void; toast: (t: string, err?: boolean) => void}) {
  const lib = useLibrary(channel);
  const [t, setT] = useState<{id: string; title: string; choices: Choices} | null>(null);
  const [mine, setMine] = useState<Changes>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => { api.videoTemplate(channel, slug).then((r) => setT(r.template), () => setT(null)); }, [channel, slug, updated]);
  if (!t || !lib) return null;
  const n = Object.keys(mine).length;
  const save = async () => {
    setSaving(true);
    try { setT((await api.setVideoTemplate(channel, slug, mine)).template); setMine({}); toast('Changed for this video only'); onSaved(); }
    catch (e) { toast((e as Error).message, true); } finally { setSaving(false); }
  };
  return (
    <div className="job">
      <span className="mono sm">Decided by the template</span>
      <a href={href({page: 'templates', template: t.id})}><b>{t.title}</b></a>
      <Decides choices={withChanges(t.choices, mine)} lib={lib} disabled={saving} onChange={(k, v) => setMine({...mine, [k]: v})} />
      {n ? <div className="row"><button className="btn sm inv" disabled={saving} onClick={() => void save()}>Change for this video</button><button className="btn sm ghost" disabled={saving} onClick={() => setMine({})}>Cancel</button></div>
        : <span className="muted" style={{fontSize: 13}}>A change here stays in this video.</span>}
    </div>
  );
}
