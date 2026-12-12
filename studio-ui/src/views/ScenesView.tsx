/**
 * Scene review. Grid: every scene with its stills, narration and voice. Focus (click a scene): one scene large, with
 * keyboard review: ← → move, A approves, C asks for changes. Decisions land in approvals.json, notes in comments.json.
 */
import {useEffect, useMemo, useState} from 'react';
import {Button, Chip, EmptyState, IconButton, Text, useToast} from '../ui';
import type {SceneState} from '../../../src/studio/api-types';
import type {VideoCtx} from './VideoPage';
import {Status} from '../status';
import {Decide} from '../parts/Decide';
import {CommentBox, CommentList} from '../parts/Comments';
import {api} from '../api';
import {langName, secs} from '../format';
import {appendSpoken, TalkPill, useHoldToTalk} from '../parts/Dictation';
import {ImageViewer} from '../parts/ImageViewer';

type Filter = 'all' | 'todo' | 'changes' | 'comments';
const FILTERS: {id: Filter; label: string; test: (s: SceneState) => boolean}[] = [
  {id: 'all', label: 'All', test: () => true},
  {id: 'todo', label: 'To review', test: (s) => s.status === 'none' || s.status === 'stale'},
  {id: 'changes', label: 'Changes asked', test: (s) => s.status === 'changes'},
  {id: 'comments', label: 'With comments', test: (s) => s.comments > 0},
];
/** The server already expands quantities and drops markers; this only trims. */
const clean = (t?: string) => (t ?? '').trim();

export function ScenesView({ctx, item}: {ctx: VideoCtx; item?: string}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [view, setView] = useState<number | null>(null);
  const scenes = ctx.video.scenes;
  const focus = scenes.findIndex((s) => s.id === item);
  if (!scenes.length) return <EmptyState title="No scenes yet" body="The storyboard (Visuals step) lists the scenes." />;
  if (focus >= 0) return <SceneFocus ctx={ctx} index={focus} />;
  const shown = scenes.filter(FILTERS.find((f) => f.id === filter)!.test);
  const counts = Object.fromEntries(FILTERS.map((f) => [f.id, scenes.filter(f.test).length]));
  const approved = scenes.filter((s) => s.status === 'approved').length;
  const viewable = shown.filter((x) => (x.stills[ctx.lang] ?? []).length);
  const vs = view !== null ? viewable[view] : undefined;
  return (
    <div className="st-stack">
      {vs && <ImageViewer index={view!} onIndex={setView} onClose={() => setView(null)}
        items={viewable.map((x) => ({src: api.file(ctx.channel, x.stills[ctx.lang][0]), title: `${x.id}${x.section ? ` · ${x.section}` : ''}`, caption: clean(x.narration[ctx.lang])}))}
        side={<SceneSide ctx={ctx} s={vs} />} />}
      <div className="st-row st-wrap">
        {FILTERS.map((f) => <Chip key={f.id} label={`${f.label} ${counts[f.id]}`} selected={filter === f.id} onClick={() => setFilter(f.id)} />)}
        <span className="st-grow" />
        <Text variant="body-s" tone="secondary">{approved} of {scenes.length} approved</Text>
        <Button size="sm" variant="secondary" icon="play" onClick={() => ctx.open('scenes', (scenes.find(FILTERS[1].test) ?? scenes[0]).id)}>Review one by one</Button>
      </div>
      {shown.length ? (
        <ul className="st-scenegrid">
          {shown.map((s) => <li key={s.id}><SceneCard ctx={ctx} s={s} onView={() => setView(shown.filter((x) => (x.stills[ctx.lang] ?? []).length).findIndex((x) => x.id === s.id))} /></li>)}
        </ul>
      ) : <EmptyState title="Nothing here" body="No scene matches this filter." />}
    </div>
  );
}

function Still({ctx, s, big, onView}: {ctx: VideoCtx; s: SceneState; big?: boolean; onView?: () => void}) {
  const stills = s.stills[ctx.lang] ?? [];
  const [k, setK] = useState(0);
  if (!stills.length) return <div className={`st-still st-still-empty${big ? ' is-big' : ''}`}><Text variant="caption" tone="secondary">No still yet (run Stills)</Text></div>;
  return (
    <button className={`st-still${big ? ' is-big' : ''}`} onClick={() => (onView ? onView() : setK((k + 1) % stills.length))} title={onView ? 'Open in the viewer' : stills.length > 1 ? 'Show the other frame' : undefined}
    >
      <img src={api.file(ctx.channel, stills[k])} alt="" loading="lazy" />
      {stills.length > 1 && <span className="st-still-tag">{k === 0 ? 'mid' : 'end'}</span>}
      <span className="st-sr">{onView ? ` frame of ${s.id}, open in the viewer` : stills.length > 1 ? ` frame of ${s.id}, show the other` : ` frame of ${s.id}`}</span>
    </button>
  );
}

function SceneCard({ctx, s, onView}: {ctx: VideoCtx; s: SceneState; onView: () => void}) {
  const [open, setOpen] = useState(false);
  const audio = s.audio[ctx.lang];
  const t = s.timing[ctx.lang];
  const comments = ctx.video.comments.filter((c) => c.scene === s.id);
  const openCount = comments.filter((c) => c.status !== 'resolved').length;
  return (
    <article className={`st-scene st-scene-${s.status}`} aria-labelledby={`sc-${s.id}`}>
      <Still ctx={ctx} s={s} onView={onView} />
      <div className="st-scene-body">
        <div className="st-row">
          <button id={`sc-${s.id}`} className="st-scene-id" onClick={() => ctx.open('scenes', s.id)}>{s.id}</button>
          {t && <Text variant="caption" tone="secondary">{secs(t.from)} · {secs(t.seconds)}</Text>}
          <span className="st-grow" />
          {s.status !== 'none' && <Status value={s.status} compact />}
        </div>
        <Text as="p" variant="body-s" className="st-narr" lang={ctx.lang}>{clean(s.narration[ctx.lang] ?? s.narration[ctx.video.base]) || <em>Silent beat</em>}</Text>
        {audio && <audio className="st-audio" src={api.file(ctx.channel, audio.path)} controls preload="none" />}
        <Decide ctx={ctx} kind="scene" id={s.id} state={s.status} lang={ctx.lang} size="sm" quiet
          extra={<Button size="sm" variant="ghost" icon="message-circle" aria-expanded={open} aria-label={openCount ? `${openCount} comments` : 'Comments'} onClick={() => setOpen(!open)}>{openCount || ''}</Button>} />
        {open && <>
          <CommentList channel={ctx.channel} slug={ctx.slug} comments={comments} onChange={ctx.upsertComment} />
          <CommentBox channel={ctx.channel} slug={ctx.slug} target={{scene: s.id, lang: ctx.lang, step: 'visuals'}} onDone={ctx.upsertComment} autoFocus />
        </>}
      </div>
    </article>
  );
}

function SceneFocus({ctx, index}: {ctx: VideoCtx; index: number}) {
  const scenes = ctx.video.scenes;
  const s = scenes[index];
  const prev = scenes[index - 1], next = scenes[index + 1];
  const comments = ctx.video.comments.filter((c) => c.scene === s.id);
  const t = s.timing[ctx.lang];
  const audio = s.audio[ctx.lang];
  const texts = useMemo(() => Object.entries(s.text).map(([k, v]) => [k, v[ctx.lang] ?? v[ctx.video.base]] as const).filter(([, v]) => v), [s, ctx.lang, ctx.video.base]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
      if (e.key === 'ArrowRight' && next) ctx.open('scenes', next.id);
      if (e.key === 'ArrowLeft' && prev) ctx.open('scenes', prev.id);
      if (e.key === 'Escape') ctx.open('scenes');
      if (e.key.toLowerCase() === 'a' && !e.metaKey && !e.ctrlKey) (document.querySelector('.st-focus .st-decide button') as HTMLButtonElement | null)?.click();
      if (e.key.toLowerCase() === 'c' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); ([...document.querySelectorAll('.st-focus .st-decide button')].find((b) => b.textContent?.includes('changes')) as HTMLButtonElement | undefined)?.click(); }
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [ctx, prev, next]);
  // Hold V and talk: the words become a comment on this scene (step Visuals, this language).
  const toast = useToast();
  const talk = useHoldToTalk(async (spoken) => {
    const text = appendSpoken('', spoken);
    try { const {comment} = await api.comment(ctx.channel, ctx.slug, {scene: s.id, lang: ctx.lang, step: 'visuals', text}); ctx.upsertComment(comment); toast(`Comment saved on ${s.id}`); }
    catch (e) { toast((e as Error).message, {variant: 'error'}); }
  });
  // Approving moves on to the next scene: the review rhythm is approve, next, approve.
  const [last, setLast] = useState({id: s.id, status: s.status});
  useEffect(() => {
    if (last.id === s.id && s.status === 'approved' && last.status !== 'approved' && next) ctx.open('scenes', next.id);
    setLast({id: s.id, status: s.status});
  }, [s.id, s.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const [view, setView] = useState<number | null>(null);
  const frames = s.stills[ctx.lang] ?? [];
  return (
    <div className="st-focus">
      {view !== null && frames[view] && <ImageViewer index={view} onIndex={setView} onClose={() => setView(null)}
        items={frames.map((f, i) => ({src: api.file(ctx.channel, f), title: `${s.id} · ${i ? 'settled end' : 'middle'} frame`}))} side={<SceneSide ctx={ctx} s={s} />} />}
      <div className="st-row">
        <Button size="sm" variant="ghost" icon="arrow-left" onClick={() => ctx.open('scenes')}>All scenes</Button>
        <span className="st-grow" />
        <Text variant="body-s" tone="secondary">Scene {index + 1} of {scenes.length}</Text>
        <IconButton icon="chevron-left" label="Previous scene (←)" disabled={!prev} onClick={() => prev && ctx.open('scenes', prev.id)} />
        <IconButton icon="chevron-right" label="Next scene (→)" disabled={!next} onClick={() => next && ctx.open('scenes', next.id)} />
      </div>
      <div className="st-focus-grid">
        <div className="st-stack">
          <div className="st-focus-stills">
            {(s.stills[ctx.lang] ?? []).length ? (s.stills[ctx.lang]).map((f, i) => (
              <figure key={f}><button className="st-still-open" onClick={() => setView(i)} aria-label={`Open the ${i ? 'end' : 'middle'} frame of ${s.id} in the viewer`}><img src={api.file(ctx.channel, f)} alt={`${s.id} ${i ? 'end' : 'middle'} frame`} /></button><figcaption>{i ? 'Settled end' : 'Middle'}</figcaption></figure>
            )) : <Still ctx={ctx} s={s} big />}
          </div>
          {audio && <audio className="st-audio" src={api.file(ctx.channel, audio.path)} controls autoPlay={false} />}
        </div>
        <div className="st-stack">
          <div className="st-row">
            <Text as="h2" variant="headline-m">{s.id}</Text>
            {s.status !== 'none' && <Status value={s.status} />}
          </div>
          <Text variant="caption" tone="secondary">{[s.section, s.component, t && `${secs(t.from)} → ${secs(t.from + t.seconds)}`].filter(Boolean).join(' · ')}</Text>
          {ctx.video.langs.map((l) => (s.narration[l] ? (
            <div key={l} className={`st-narr-block${l === ctx.lang ? ' is-current' : ''}`}>
              <Text variant="label" tone="secondary">{langName(l)}</Text>
              <Text as="p" variant="body" lang={l}>{clean(s.narration[l])}</Text>
            </div>) : null))}
          {texts.length > 0 && (
            <div className="st-narr-block">
              <Text variant="label" tone="secondary">On screen</Text>
              <ul className="st-onscreen">{texts.map(([k, v]) => <li key={k}><code>{k}</code> {v}</li>)}</ul>
            </div>
          )}
          {s.note && <Text as="p" variant="body-s" tone="secondary">Note: {s.note}</Text>}
          <Decide ctx={ctx} kind="scene" id={s.id} state={s.status} lang={ctx.lang} />
          <Text variant="caption" tone="secondary">Keys: A approve · C ask for changes · {talk.supported ? 'hold V to talk a comment · ' : ''}← → move · Esc grid</Text>
          <TalkPill d={talk} target={`comment on ${s.id}`} />
          <CommentList channel={ctx.channel} slug={ctx.slug} comments={comments} onChange={ctx.upsertComment} />
          <CommentBox channel={ctx.channel} slug={ctx.slug} target={{scene: s.id, lang: ctx.lang, step: 'visuals'}} onDone={ctx.upsertComment} placeholder={`Note on ${s.id} (${langName(ctx.lang)})`} />
        </div>
      </div>
    </div>
  );
}

/** The viewer's side panel for a scene: what it says, its status, and the decision (A / C work here too). */
function SceneSide({ctx, s}: {ctx: VideoCtx; s: SceneState}) {
  const t = s.timing[ctx.lang];
  const comments = ctx.video.comments.filter((c) => c.scene === s.id);
  return (
    <div className="st-stack">
      <div className="st-row"><Text as="h2" variant="title">{s.id}</Text>{s.status !== 'none' && <Status value={s.status} />}</div>
      <Text variant="caption" tone="secondary">{[s.section, s.component, t && `${secs(t.from)} → ${secs(t.from + t.seconds)}`].filter(Boolean).join(' · ')}</Text>
      <Text as="p" variant="body" lang={ctx.lang}>{clean(s.narration[ctx.lang] ?? s.narration[ctx.video.base]) || <em>Silent beat</em>}</Text>
      <Decide ctx={ctx} kind="scene" id={s.id} state={s.status} lang={ctx.lang} />
      <CommentList channel={ctx.channel} slug={ctx.slug} comments={comments} onChange={ctx.upsertComment} />
    </div>
  );
}
