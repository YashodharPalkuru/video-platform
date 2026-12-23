/**
 * The library: templates, and what they pick from (formats, styles, hosts, voices). A tab here = an entry in TABS.
 * Read-only: entries are folders in the platform repo (templates/formats, voices/library.json).
 */
import {useEffect, useState} from 'react';
import type {FormatCard, LibraryView, LibraryVoice} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {PageHead, Tabs} from '../parts/Page';
import {href} from '../route';

const TABS = [['templates', 'Templates'], ['formats', 'Formats'], ['styles', 'Styles'], ['hosts', 'Hosts'], ['voices', 'Voices']] as const;
/** The Library's head, the same on every tab: templates and styles have pages of their own, the rest are tabs here. */
export const LibraryHead = ({on, about, children}: {on: string; about: string; children?: React.ReactNode}) => (<>
  <PageHead title="Library">{children}</PageHead>
  <Tabs label="Library" on={on} tabs={TABS.map(([id, name]) => ({id, name, to: href(id === 'templates' || id === 'styles' ? {page: id} : {page: 'library', slug: id})}))} />
  <p className="muted page-about">{about}</p>
</>);

export function LibraryPage({tab = 'formats', channel}: {tab?: string; channel?: string}) {
  const {title} = useStudio();
  const name = TABS.find(([id]) => id === tab)?.[1] ?? 'Formats';
  useEffect(() => title(name), [title, name]);
  return <main className="page wide">{tab === 'voices' ? <Voices channel={channel} /> : tab === 'hosts' ? <Hosts /> : <Formats />}</main>;
}
const min = (s: number) => (s < 60 ? `${s} s` : `${Math.round(s / 60)}`);

function Formats() {
  const {toast} = useStudio();
  const [list, setList] = useState<FormatCard[] | null>(null);
  useEffect(() => { api.formats().then((r) => setList(r.formats), (e) => toast(errText(e), true)); }, [toast]);
  return (<>
    <LibraryHead on="formats" about="A format is how the story is told: its parts, their order and their pace. It never decides the look, so any style can draw it." />
    {!list ? <div className="empty">Loading…</div> : <div className="tpl-grid">{list.map((f) => (
      <article key={f.id} className="tpl-card">
        <b>{f.title}</b><span className="muted" style={{fontSize: 14}}>{f.summary}</span>
        <ol className="fmt-parts">{f.sections.map((s) => <li key={s.name}><span className="fmt-bar" aria-hidden="true"><i style={{width: `${s.share * 100 * 2.5}%`}} /></span><span>{s.name}</span><span className="mono sm">{Math.round(s.share * 100)}%</span></li>)}</ol>
        <span className="mono sm">{min(f.length[0])} to {min(f.length[1])}{f.length[1] < 60 ? '' : ' min'} · {f.wpm[0]} to {f.wpm[1]} words a minute</span>
      </article>))}</div>}
  </>);
}

const useLib = (channel?: string) => {
  const {toast} = useStudio();
  const [lib, setLib] = useState<LibraryView | null>(null);
  useEffect(() => { api.library(channel).then(setLib, (e) => toast(errText(e), true)); }, [channel, toast]);
  return lib;
};

function Hosts() {
  const lib = useLib();
  return (<>
    <LibraryHead on="hosts" about="A host is who the viewer meets. A template names one, and a plan for where they sit. An AI avatar cannot be made yet." />
    {!lib ? <div className="empty">Loading…</div> : <div className="tpl-grid">{lib.hosts.map((h) => <article key={h.id} className="tpl-card"><b>{h.title}</b><span className="muted" style={{fontSize: 14}}>{h.summary}</span>{h.needs ? <span className="muted" style={{fontSize: 13}}>Needs {h.needs.join('; ')}</span> : null}</article>)}</div>}
    {lib?.plans.length ? <><h2>Where the host sits</h2><div className="tpl-grid">{lib.plans.map((p) => <article key={p.id} className="tpl-card"><b>{p.title}</b><span className="muted" style={{fontSize: 14}}>{p.summary}</span></article>)}</div></> : null}
  </>);
}

const LANG: Record<string, string> = {en: 'English', te: 'Telugu', hi: 'Hindi'};
const FROM: Record<LibraryVoice['from'], string> = {narrator: "This channel's narrator", channel: "This channel's voice", catalogue: ''};
function Voices({channel}: {channel?: string}) {
  const lib = useLib(channel);
  const [lang, setLang] = useState('');
  const [hear, setHear] = useState<string>();
  const [err, setErr] = useState(false);
  const langs = [...new Set((lib?.voices ?? []).flatMap((v) => v.lang ?? []))];
  const list = (lib?.voices ?? []).filter((v) => !lang || !v.lang || v.lang === lang);
  return (<>
    <LibraryHead on="voices" about="The narrators a template can name. Hearing one plays its own free sample; nothing is charged." />
    {!lib ? <div className="empty">Loading…</div> : (<>
      {langs.length > 1 ? <div className="row" style={{gap: 8}}>{['', ...langs].map((l) => <button key={l} className="btn sm ghost" aria-pressed={lang === l} onClick={() => setLang(l)}>{l ? LANG[l] ?? l : 'All languages'}</button>)}</div> : null}
      <div className="tpl-grid">{list.map((v) => (
        <article key={v.id} className="tpl-card">
          <b>{v.name}</b><span className="muted" style={{fontSize: 14}}>{v.about ?? 'No description'}</span>
          <span className="mono sm">{[v.lang && (LANG[v.lang] ?? v.lang), FROM[v.from]].filter(Boolean).join(' · ')}</span>
          {hear === v.id ? (err ? <span className="failed" style={{fontSize: 13}}>No sample could be loaded: check the ElevenLabs key in Settings, under Accounts and keys.</span> : <audio src={api.voiceFile(channel ?? '', v.id)} controls autoPlay onError={() => setErr(true)} />)
            : channel ? <div><button className="btn sm" aria-label={`Hear ${v.name}`} onClick={() => { setErr(false); setHear(v.id); }}>Hear it</button></div> : null}
        </article>))}</div>
    </>)}
  </>);
}
