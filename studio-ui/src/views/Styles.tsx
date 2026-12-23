/**
 * Styles: the platform's style library (templates/styles/<id>/), how each one looks, moves and sounds. Cards on shelves
 * by what the picture looks like, best first (ready styles by audit score, then drafts), each with a 5 s loop; "What's
 * your video about?" asks the suggester which styles fit.
 * Read-only: styles are made in the platform repo (docs/styles.md).
 */
import {useEffect, useRef, useState} from 'react';
import type {StyleDetail, StyleSuggestions, StyleSummary} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {href} from '../route';
import {LibraryHead} from './Library';
import {Markdown} from '../parts/Markdown';

/** Shelf headings, in gallery order (STYLE_FAMILIES in src/styles/intents.ts). */
const SHELVES: [string, string][] = [
  ['titles', 'Titles and openers'], ['where', 'Places and maps'], ['numbers', 'Numbers and charts'], ['machine', 'Machines and systems'],
  ['scale', 'Size and scale'], ['history', 'History and records'], ['screens', 'Screens and software'], ['worlds', 'Story worlds'],
  ['characters', 'People and characters'], ['painted', 'Painted pictures'], ['comic', 'Comics'], ['other', 'More styles'],
];
const USE: Record<string, string> = {video: 'Whole video', scene: 'Guest scene', title: 'Titles'};
/** Best first: ready styles before drafts, then the higher audit score (rankStyles in src/styles/library.ts). */
const ranked = (l: StyleSummary[]) => [...l].sort((a, b) => Number(a.audit?.status !== 'ready') - Number(b.audit?.status !== 'ready') || (b.audit?.score ?? 0) - (a.audit?.score ?? 0) || a.id.localeCompare(b.id));
const isDraft = (s: StyleSummary) => !!s.audit && s.audit.status !== 'ready';

export function Styles({id}: {id?: string}) {
  const {toast, title} = useStudio();
  const [list, setList] = useState<StyleSummary[] | null>(null);
  const [topic, setTopic] = useState('');
  const [sug, setSug] = useState<StyleSuggestions | null>(null);
  const [asking, setAsking] = useState(false);
  useEffect(() => { title('Styles'); api.styles().then((r) => setList(r.styles), (e) => toast(errText(e), true)); }, [title, toast]);
  const ask = async () => {
    if (!topic.trim()) { setSug(null); return; }
    setAsking(true);
    try { setSug(await api.suggestStyles(topic.trim())); } catch (e) { toast(errText(e), true); } finally { setAsking(false); }
  };
  const mark = (s: StyleSummary) => {
    const b = sug?.base.findIndex((x) => x.id === s.id) ?? -1;
    if (b >= 0) return {kind: 'base' as const, label: b === 0 ? 'Best fit' : 'Also fits', why: sug!.base[b].why};
    const g = sug?.guests.find((x) => x.id === s.id);
    return g ? {kind: 'guest' as const, label: 'Good guest', why: g.why} : undefined;
  };
  const byShelf = SHELVES.map(([f, name]) => [name, ranked((list ?? []).filter((s) => (s.family && SHELVES.some(([k]) => k === s.family) ? s.family : 'other') === f))] as const).filter(([, l]) => l.length);
  const picked = sug ? [...sug.base.map((b) => b.id), ...sug.guests.map((g) => g.id)].map((x) => list?.find((s) => s.id === x)).filter((s): s is StyleSummary => !!s) : [];
  return (
    <main className="page wide">
      {id ? <StyleView id={id} /> : (<>
        <LibraryHead on="styles" about="A style is how a video looks, moves and sounds. One carries the whole video; a few shots can borrow another." />
        <form className="sty-ask" onSubmit={(e) => { e.preventDefault(); void ask(); }}>
          <label htmlFor="sty-topic"><b>What's your video about?</b></label>
          <div className="row" style={{gap: 8, flexWrap: 'wrap'}}>
            <input id="sty-topic" className="sty-input" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Where the Three Gorges Dam stands, and how its turbines make power" />
            <button className="btn sm inv" disabled={asking || !topic.trim()}>{asking ? 'Looking…' : 'Suggest styles'}</button>
            {sug ? <button type="button" className="btn sm ghost" onClick={() => { setSug(null); setTopic(''); }}>Clear</button> : null}
          </div>
          {sug && !picked.length ? <span className="muted">Nothing in that points at one style yet: any of these can carry it. Try naming what the video shows (a place, a machine, a number, a story).</span> : null}
          {picked.length ? <div className="sty-picks">{picked.map((s) => { const m = mark(s)!; return (
            <a key={s.id} className={`sty-pick ${m.kind}`} href={href({page: 'styles', style: s.id})}><span className="mono sm">{m.label}{isDraft(s) ? ' · draft' : ''}</span><b>{s.title}</b><span className="muted">{m.why}</span></a>
          ); })}</div> : null}
        </form>
        {!list ? <div className="empty">Loading…</div>
          : !list.length ? <div className="panel"><b>No styles yet.</b><span className="muted">Styles live in the platform repo under templates/styles/.</span></div>
          : byShelf.map(([name, l]) => (
            <section key={name} className="sty-shelf" aria-label={name}>
              <h2>{name}</h2>
              <div className="tpl-grid">{l.map((s) => <Card key={s.id} s={s} mark={mark(s)} />)}</div>
            </section>
          ))}
      </>)}
    </main>
  );
}

/** Plays when on screen (or on hover when the viewer asked for less motion); the poster stands in otherwise. */
function Preview({s, big}: {s: StyleSummary; big?: boolean}) {
  const v = useRef<HTMLVideoElement>(null);
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    const el = v.current;
    if (!el || still || typeof IntersectionObserver !== 'function') return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) void el.play().catch(() => {}); else el.pause(); }, {threshold: 0.6});
    io.observe(el); return () => io.disconnect();
  }, [still, s.preview?.video]);
  if (!s.preview) return (
    <div className={`sty-pre none${big ? ' big' : ''}`} aria-label={`${s.title}: no preview yet`}>
      <div className="sty-sw">{(s.palette.length ? s.palette : ['#444', '#777', '#aaa']).map((c, i) => <span key={i} style={{background: c}} />)}</div>
      <span className="mono sm">Preview coming</span>
    </div>
  );
  const poster = api.styleFile(s.id, s.preview.poster);
  return (
    <div className={`sty-pre${big ? ' big' : ''}`}>
      {s.preview.video ? <video ref={v} src={api.styleFile(s.id, s.preview.video)} poster={poster} muted loop playsInline preload="none" controls={big}
        onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})} onMouseLeave={(e) => { if (still) e.currentTarget.pause(); }} aria-label={`${s.title}: 5 second preview`} />
        : <img src={poster} alt={`${s.title}: a still`} loading="lazy" />}
    </div>
  );
}

/** The auditor's score (vp styles audit): green from 9, amber from 7, red below. */
const band = (n: number) => (n >= 9 ? 'good' : n >= 7 ? 'fair' : 'low');
const Score = ({s}: {s: StyleSummary}) => s.audit ? (
  <span className={`sty-chip sty-score ${band(s.audit.score)}`} title={`Audit ${s.audit.score}/10 (look ${s.audit.look ?? 'not reviewed'}${s.audit.files !== undefined ? `, files ${s.audit.files}` : ''})${s.audit.top ? `. First fix: ${s.audit.top}` : ': nothing to fix'}`}>Quality {s.audit.score.toFixed(1)}</span>
) : null;

const Chips = ({s}: {s: StyleSummary}) => (
  <div className="sty-chips">
    <Score s={s} />
    {isDraft(s) ? <span className="sty-chip sty-draft" title="Still being raised: it ships as ready once its look review is 8 or more and its demo film is built">Draft</span> : null}
    {s.uses.map((u) => <span key={u} className="sty-chip">{USE[u] ?? u}</span>)}
    {s.render !== 'scenes' ? <span className="sty-chip warm" title="Pictures are generated images, so each video needs an image budget">Needs images</span> : null}
  </div>
);

const Card = ({s, mark}: {s: StyleSummary; mark?: {kind: 'base' | 'guest'; label: string; why: string}}) => (
  <a className={`tpl-card sty-card${mark ? ` on ${mark.kind}` : ''}`} href={href({page: 'styles', style: s.id})}>
    <Preview s={s} />
    <div className="row" style={{justifyContent: 'space-between', gap: 8, alignItems: 'baseline'}}>
      <b>{s.title}</b>
      {mark ? <span className="mono sm sty-flag">{mark.label}</span> : null}
    </div>
    {s.broken ? <span className="failed">This style does not load: {s.broken}</span>
      : s.bestFor.length ? <span className="muted sty-best">Best for: {s.bestFor.slice(0, 3).join('; ')}</span>
      : <span className="muted sty-best">{s.summary}</span>}
    {mark ? <span className="sty-why">{mark.why}</span> : null}
    {s.broken ? null : <Chips s={s} />}
  </a>
);

function StyleView({id}: {id: string}) {
  const {toast, title} = useStudio();
  const [s, setS] = useState<StyleDetail | null>(null);
  useEffect(() => { setS(null); api.style(id).then((x) => { setS(x); title(x.title); }, (e) => toast(errText(e), true)); }, [id, toast, title]);
  if (!s) return <div className="empty">Loading…</div>;
  const sp = s.spec;
  return (
    <div className="panel sty-detail">
      <a className="mono sm" href={href({page: 'styles'})}>← All styles</a>
      <div className="sty-head">
        <Preview s={s} big />
        <div style={{display: 'flex', flexDirection: 'column', gap: 10}}>
          <h2 style={{margin: 0}}>{sp.title}</h2>
          <p style={{margin: 0}}>{sp.summary}</p>
          {sp.bestFor.length ? <p className="muted" style={{margin: 0}}><b>Best for:</b> {sp.bestFor.join('; ')}</p> : null}
          <Chips s={s} />
          <blockquote className="sty-essence">{sp.essence}</blockquote>
          {s.problems.length ? <ul className="failed">{s.problems.map((p) => <li key={p}>{p}</li>)}</ul> : null}
        </div>
      </div>
      {sp.library?.scenes.length ? (<>
        <h3>Scenes</h3>
        <p className="muted" style={{margin: 0}}>Ready-made scenes from the design-studio style library (<span className="mono sm">{sp.library.style}</span>). A video in this style uses them as they are, or calls one as a guest.</p>
        <div className="sty-scenes">{sp.library.scenes.map((sc) => s.clips.includes(sc) ? (
          <figure key={sc} className="sty-scene">
            <video src={api.styleFile(s.id, `previews/${sc}.mp4`)} poster={api.styleFile(s.id, `previews/${sc}.jpg`)} muted loop playsInline preload="none" controls
              onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})} aria-label={`${sp.title}: scene ${sc}`} />
            <figcaption className="mono sm">{sc}</figcaption>
          </figure>) : (
          <figure key={sc} className="sty-scene"><div className="sty-pre none" aria-label={`${sc}: no clip yet`} /><figcaption className="mono sm">{sc} · clip coming</figcaption></figure>))}</div>
      </>) : null}
      {s.audit ? (<>
        <h3>Audit: {s.audit.score.toFixed(1)}/10</h3>
        <p className="muted" style={{margin: 0}}>Mostly the finished look: Claude scores the preview frames by eye, next to a reference video when the channel has one (video-style skill). The rest checks the style's files (vp styles audit {s.id}).{s.audit.look === undefined ? ' Nobody has scored the look yet, so the score stops at 6.' : ` Look ${s.audit.look}/10, reviewed ${s.spec.review?.at ?? ''} against ${s.spec.review?.against === 'essence' ? 'the essence' : (s.spec.review?.reference ?? 'a reference')}; files ${s.audit.files}/10 (complete files lift the look by 1 at most; depth and proof are where most files lose points).`}{s.audit.nearest ? ` Nearest style: ${s.audit.nearest.id} (${Math.round(s.audit.nearest.similarity * 100)}% alike).` : ''}</p>
        <div className="sty-audit">{s.audit.categories.map((c) => (
          <div key={c.id} className="sty-audit-row">
            <div className="row" style={{gap: 8, alignItems: 'baseline'}}>{c.id === 'look' && s.audit?.look === undefined ? <span className="sty-chip sty-score">n/a</span> : <span className={`sty-chip sty-score ${band(c.score)}`}>{c.score.toFixed(1)}</span>}<b>{c.title}</b><span className="muted mono sm">{c.id === 'look' ? '70% of the score' : `weight ${c.weight}`}</span></div>
            {c.fixes.length ? <ul className="sty-list">{c.fixes.map((f) => <li key={f}>{f}</li>)}</ul> : <span className="muted sm">Nothing to fix.</span>}
          </div>
        ))}</div>
      </>) : null}
      <h3>Camera</h3>
      <p className="muted" style={{margin: 0}}>How the style shows each kind of shot. Motion: {sp.feel.ease} easing{sp.feel.notes ? `. ${sp.feel.notes}` : ''}</p>
      <div className="sty-tw"><table className="sty-table" tabIndex={0}>
        <thead><tr><th>Shot</th><th>Move</th><th>How it looks</th></tr></thead>
        <tbody>{Object.entries(sp.camera).map(([intent, c]) => <tr key={intent}><td className="mono sm">{intent}</td><td>{c.move}</td><td>{c.how}</td></tr>)}</tbody>
      </table></div>
      <Pairs title="Transitions" rows={sp.transitions.map((t) => [t.id, t.how])} />
      {sp.bridges.length ? <Pairs title="As a guest: how it comes in and goes out" rows={sp.bridges.map((b) => [b.id, b.how])} /> : null}
      {sp.signatures.length ? <Pairs title="Signature moments" rows={sp.signatures.map((x) => [x.id, `Fits ${x.fits}. ${x.how}`])} /> : null}
      <Pairs title="Sound" rows={[['Effects', sp.sound.sfx], ['Music', sp.sound.instruments], ...(sp.sound.ambience ? [['Ambience', sp.sound.ambience] as [string, string]] : [])]} />
      {sp.pitfalls.length ? (<><h3>Pitfalls</h3><ul className="sty-list">{sp.pitfalls.map((p) => <li key={p}>{p}</li>)}</ul></>) : null}
      {s.text ? (<><h3>How Claude makes it</h3><div className="md"><Markdown text={s.text} /></div></>) : null}
      <span className="mono sm">templates/styles/{s.id}/style.json · style.md</span>
    </div>
  );
}

const Pairs = ({title, rows}: {title: string; rows: [string, string][]}) => (
  <>
    <h3>{title}</h3>
    <dl className="sty-pairs">{rows.map(([k, v]) => <div key={k}><dt className="mono sm">{k}</dt><dd>{v}</dd></div>)}</dl>
  </>
);
