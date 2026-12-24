/**
 * The library inside a video: what suits its topic first, then every template, format and style, each playing a short
 * preview. The owner selects, then presses once; nothing changes before that. A template can be made here too, from what
 * is selected or with Claude. New library folders show up by themselves (GET /api/library/shelf).
 */
import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import type {Clip, Shelf, ShelfItem} from '../../../src/studio/api-types';
import {suggested} from '../../../src/templates/fit';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {Icon} from '../icons';
import {NewTemplate} from '../views/Templates';
import type {SetupState} from './SetupPanel';

type Kind = 'template' | 'format' | 'style';
type Picks = Partial<Record<Kind, string>>;
const KINDS: [Kind, keyof Shelf, string, string][] = [
  ['template', 'templates', 'Templates', 'A template sets the story, the look, the host and the music in one go.'],
  ['style', 'styles', 'Styles', 'How the video looks and moves.'],
  ['format', 'formats', 'Formats', 'How the story is told: its parts and their order.'],
];
const NAME: Record<Kind, string> = {template: 'Template', format: 'Format', style: 'Style'};
type Tab = 'fits' | Kind | 'new';
const minutes = ([a, b]: [number, number]) => (b < 60 ? `${a} to ${b} seconds` : `${Math.round(a / 60)} to ${Math.round(b / 60)} minutes`);

export function Picker({channel, slug, setup, shotsMade, onClose, onSaved}: {channel: string; slug: string; setup: SetupState; shotsMade: boolean; onClose: () => void; onSaved: () => void}) {
  const {toast, ws} = useStudio();
  const {s} = setup;
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const [tab, setTab] = useState<Tab>('fits');
  const [picks, setPicks] = useState<Picks>({});
  const [saving, setSaving] = useState(false);
  const box = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null);
  const load = () => api.shelf().then(setShelf, (e) => toast(errText(e), true));
  useEffect(() => { void load(); box.current?.focus(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  // The page behind stays where it is, and only the picker can be reached.
  useEffect(() => { const app = document.getElementById('root'), was = document.body.style.overflow; document.body.style.overflow = 'hidden'; app?.setAttribute('inert', ''); return () => { document.body.style.overflow = was; app?.removeAttribute('inert'); }; }, []);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [tab]);

  const find = (kind: Kind, id?: string): ShelfItem | undefined => shelf?.[`${kind}s`].find((x) => x.id === id);
  const now: Picks = {template: s?.template?.id, format: s?.choices.format, style: s?.choices.style};
  // A template brings its own story and look; one picked after it changes that part.
  const pick = (kind: Kind, id: string) => setPicks((p) => { const {[kind]: was, ...rest} = p; return was === id ? rest : kind === 'template' ? {template: id} : {...rest, [kind]: id}; });
  const chosen = KINDS.flatMap(([k]) => (picks[k] ? [k] : []));
  const parts = (p: Picks) => Object.fromEntries((['format', 'style'] as const).flatMap((k) => (p[k] ? [[k, p[k]!]] : [])));
  const use = async () => {
    if (shotsMade && !confirm('The shots of this video are already made. Change what it is made with anyway? The lead reworks what this touches, and asks before anything paid is made again.')) return;
    setSaving(true);
    try { setup.set(await api.changeSetup(channel, slug, {...(picks.template ? {template: picks.template} : {}), choices: parts(picks)})); toast('Changed for this video'); onSaved(); onClose(); }
    catch (e) { toast(errText(e), true); } finally { setSaving(false); }
  };
  const made = async (id: string) => { await load(); setPicks({template: id}); setTab('template'); };

  const card = (kind: Kind, x: ShelfItem, why?: string, label?: string) => {
    const t = kind === 'template' ? shelf?.templates.find((y) => y.id === x.id) : undefined, st = kind === 'style' ? shelf?.styles.find((y) => y.id === x.id) : undefined, f = kind === 'format' ? shelf?.formats.find((y) => y.id === x.id) : undefined;
    const names = t ? [find('format', t.choices.format)?.title, find('style', t.choices.style)?.title].filter(Boolean).join(' · ') : '';
    const note = f ? `${f.tall ? 'Tall Short, ' : ''}${minutes(f.length)}${f.shownIn ? `. Shown in ${find('style', f.shownIn)?.title}` : ''}` : t ? names || 'Written rules only: the lead reads them' : st?.images ? 'Needs generated pictures' : '';
    const on = picks[kind] === x.id;
    return (
      <article key={`${kind}/${x.id}`} className={`pk-card${on ? ' on' : ''}`} onClick={() => pick(kind, x.id)}>
        <Reel item={x} pictures={t?.pictures} />
        <div className="pk-name"><h3>{x.title}</h3>{now[kind] === x.id ? <span className="mono sm">In use now</span> : label ? <span className="mono sm pk-best">{label}</span> : null}</div>
        <p>{why || x.summary}</p>
        {note ? <span className="pk-note">{note}</span> : null}
        <button className={`btn sm${on ? ' inv' : ''}`} aria-pressed={on} aria-label={`Select ${x.title}`} onClick={(e) => { e.stopPropagation(); pick(kind, x.id); }}>{on ? <><Icon name="check" size={14} /> Selected</> : 'Select'}</button>
      </article>
    );
  };
  const fits = () => {
    const rows = s?.fit ? KINDS.map(([k, , title, about]) => ({k, title, about, l: suggested(s.fit!, k).flatMap((p) => { const x = find(k, p.id); return x ? [{x, why: p.why}] : []; })})) : [];
    const any = rows.some((r) => r.l.length);
    return (<>
      {s?.fitting ? <p className="pk-wait" role="status"><span className="dot live" /> Reading the {s.fit ? 'video again' : 'topic'} to find what suits it. About a minute. You can look through the other tabs meanwhile.</p>
        : !s?.fit ? <p className="pk-wait">Nothing suggested yet. <button className="btn sm" onClick={() => api.suggestSetup(channel, slug).then(setup.set, (e) => toast(errText(e), true))}>Suggest now</button></p>
        : !any ? <p className="pk-wait">Nothing stands out for this topic, so any of them can carry it. Look through the other tabs.</p> : null}
      {rows.map(({k, title, about, l}) => (l.length ? (
        <section key={k} aria-label={`${title} that suit it`}><div className="pk-head"><h3>{title}</h3><span className="muted">{about}</span></div>
          <div className="pk-grid">{l.map(({x, why}, i) => card(k, x, why, i === 0 ? 'Fits best' : 'Also fits'))}</div></section>
      ) : k === 'template' && any ? <p key={k} className="pk-wait">No template really suits this topic. Look at the styles and formats below: you can save what you select as a template.</p> : null))}
    </>);
  };
  const tabs: [Tab, string][] = [['fits', 'Suggested'], ...KINDS.map(([k, , t]): [Tab, string] => [k, t]), ['new', 'Create']];
  const [, key, , about] = KINDS.find(([k]) => k === tab) ?? [];
  return createPortal(
    <div className="board-wrap pk-wrap" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="board pk" role="dialog" aria-modal="true" aria-labelledby="pk-title" tabIndex={-1} ref={box}>
        <header className="pk-top"><h2 id="pk-title">Choose how to make this video</h2><button className="round ghost" aria-label="Close the library" onClick={onClose}><Icon name="x" size={18} /></button></header>
        <nav className="pk-tabs" aria-label="Library">{tabs.map(([id, name]) => <button key={id} aria-current={tab === id ? 'page' : undefined} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{name}</button>)}</nav>
        <div className="pk-body" ref={body}>
          {tab === 'new' ? <Create channel={channel} slug={slug} picks={picks} now={now} title={(k, id) => find(k, id)?.title ?? id} remote={!!ws?.client?.remote} onMade={(id) => void made(id)} />
            : !shelf ? <div className="empty">Loading…</div>
            : tab === 'fits' ? fits()
            : <><p className="muted pk-about">{about}</p><div className="pk-grid">{(shelf[key!] as ShelfItem[]).map((x) => card(tab as Kind, x))}</div></>}
        </div>
        {tab === 'new' && !chosen.length ? null : <footer className="pk-foot">
          <div className="pk-picked" role="status">{chosen.length ? chosen.map((k) => <span key={k}><span className="muted">{NAME[k]}</span> <b>{find(k, picks[k])?.title ?? picks[k]}</b></span>) : <span className="muted">Select a template, or a style and a format. Nothing changes until you do.</span>}</div>
          <div className="row">{chosen.length ? <button className="btn ghost" onClick={() => setPicks({})}>Clear</button> : <button className="btn" onClick={onClose}>Keep what it has</button>}
            {chosen.length ? <button className="btn red" disabled={saving || !!s?.settingUp} onClick={() => void use()}>{s?.settingUp ? 'Still setting up…' : 'Use for this video'}</button> : null}</div>
        </footer>}
      </div>
    </div>, document.body);
}

/** An entry's clips, one after the other, while it is on screen. With less motion asked for, it waits for a press. */
function Reel({item, pictures}: {item: ShelfItem; pictures?: string[]}) {
  const v = useRef<HTMLVideoElement>(null), seen = useRef(false);
  const [i, setI] = useState(0);
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [on, setOn] = useState(!still);
  const clip: Clip | undefined = item.clips[i];
  useEffect(() => {
    const el = v.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { seen.current = e.isIntersecting; if (e.isIntersecting && on) void el.play().catch(() => {}); else el.pause(); }, {threshold: 0.5});
    io.observe(el); return () => io.disconnect();
  }, [on]);
  useEffect(() => { if (i > 0 && on && seen.current) void v.current?.play().catch(() => {}); }, [i, on]);
  if (pictures?.length) return <div className="pk-reel"><img src={api.templateFile(item.id, pictures[0])} alt="" loading="lazy" /></div>;
  if (!clip || !item.shownIn) return <div className="pk-reel none"><span className="muted">No preview</span></div>;
  const file = (p: string) => api.styleFile(item.shownIn!, p), many = item.clips.length > 1;
  return (
    <div className="pk-reel">
      <video ref={v} src={file(clip.video)} poster={file(clip.poster)} muted playsInline preload="none" loop={!many} aria-label={`${item.title}: preview`} onEnded={() => setI((i + 1) % item.clips.length)} />
      {clip.says ? <span className="pk-says">{clip.says}</span> : null}
      {many ? <span className="pk-dots" aria-hidden="true">{item.clips.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</span> : null}
      {still ? <button className="pk-play" aria-label={`${on ? 'Pause' : 'Play'} the preview of ${item.title}`} onClick={(e) => { e.stopPropagation(); setOn(!on); }}>{on ? 'Pause' : 'Play'}</button> : null}
    </div>
  );
}

/** A template from what is selected (or what the video has), under a name; or a whole one with Claude, on the studio computer. */
function Create({channel, slug, picks, now, title, remote, onMade}: {channel: string; slug: string; picks: Picks; now: Picks; title: (k: Kind, id: string) => string; remote: boolean; onMade: (id: string) => void}) {
  const {toast} = useStudio();
  const [name, setName] = useState(''), [busy, setBusy] = useState(false), [more, setMore] = useState(false);
  const base = picks.template ?? now.template;
  const save = async () => {
    setBusy(true);
    try {
      const {template: _, ...own} = picks, t = await api.saveSetup(channel, slug, {title: name.trim(), ...(base ? {template: base} : {}), choices: own});
      toast(`Template "${t.title}" saved`); onMade(t.id);
    } catch (e) { toast(errText(e), true); } finally { setBusy(false); }
  };
  const has = picks.template ? {...picks} : {...now, ...picks};
  return (<div className="pk-new">
    <section>
      <h3>Save what you selected</h3>
      <p className="muted">{Object.keys(picks).length ? 'Your selection, with the host, voice and music that go with it.' : 'Nothing is selected, so this keeps what the video has now. Select a style or a format first to change it.'}</p>
      <dl className="tpl-has">{KINDS.flatMap(([k]) => (has[k] ? [<div key={k}><dt className="mono sm">{k === 'template' ? 'Starts from' : NAME[k]}</dt><dd>{title(k, has[k]!)}</dd></div>] : []))}</dl>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void save(); }}>
        <input className="input" aria-label="Name of the template" placeholder="A name for it" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn inv" disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save template'}</button>
      </form>
    </section>
    <section>
      <h3>Make one with Claude</h3>
      {remote ? <p className="muted">Talking one through, or making one from an example video, works on the studio computer. Saving your selection works here.</p>
        : more ? <NewTemplate bare channel={channel} onSaved={(t) => onMade(t.id)} />
        : <><p className="muted">Talk it through, or start from an example video or one of your own videos.</p><div><button className="btn" onClick={() => setMore(true)}>Start</button></div></>}
    </section>
  </div>);
}
