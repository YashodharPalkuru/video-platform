/** Watch the latest render with the scene list beside it; comments pin to the current time and scene. */
import {useEffect, useMemo, useRef, useState} from 'react';
import {Alert, Button, EmptyState, Select, Text, useToast} from '../ui';
import type {VideoCtx} from './VideoPage';
import {api} from '../api';
import {Decide} from '../parts/Decide';
import {StandardNote, standardBlock} from '../parts/StandardNote';
import {CommentBox} from '../parts/Comments';
import {Status} from '../status';
import {ago, clock, secs} from '../format';
import {appendSpoken, TalkPill, useHoldToTalk} from '../parts/Dictation';

export function WatchView({ctx}: {ctx: VideoCtx}) {
  const {video, lang} = ctx;
  const render = video.steps.find((s) => s.id === 'render')!;
  const latest = render.outputs.find((o) => o.kind === 'video' && o.lang === lang);
  // Earlier renders (vp render keeps them in drafts/): watch any of them; comments and approval stay on the latest.
  const earlier = video.drafts?.[lang] ?? [];
  const [pick, setPick] = useState('');
  const old = earlier.find((d) => d.path === pick) ?? (latest ? undefined : earlier[0]);
  const file = old ? {path: old.path, mtime: old.at} : latest;
  const el = useRef<HTMLVideoElement>(null);
  const [t, setT] = useState(0);
  const timeline = useMemo(() => video.scenes.filter((s) => s.timing[lang]).map((s) => ({id: s.id, from: s.timing[lang].from, to: s.timing[lang].from + s.timing[lang].seconds, status: s.status})), [video.scenes, lang]);
  const now = timeline.find((s) => t >= s.from && t < s.to);
  const timed = video.comments.filter((c) => c.time !== undefined && (!c.lang || c.lang === lang)).sort((a, b) => a.time! - b.time!);
  // Hold V and talk: the video pauses, and the words become a comment pinned to that moment and scene.
  const toast = useToast();
  const pin = useRef<{time: number; scene?: string}>({time: 0});
  const talk = useHoldToTalk(async (spoken) => {
    const text = appendSpoken('', spoken);
    try { const {comment} = await api.comment(ctx.channel, ctx.slug, {step: 'render', lang, ...pin.current, text}); ctx.upsertComment(comment); toast(`Comment saved at ${secs(pin.current.time)}`); }
    catch (e) { toast((e as Error).message, {variant: 'error'}); }
  });
  useEffect(() => { if (talk.listening) { el.current?.pause(); pin.current = {time: +t.toFixed(1), scene: now?.id}; } }, [talk.listening]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!file) return <EmptyState title="No render yet" body="Run the Render step (a 720p draft takes a minute or two), then watch it here." action={<Button variant="primary" icon="arrow-right" onClick={() => ctx.open('steps', 'render')}>Go to Render</Button>} />;
  const seek = (s: number) => { if (el.current) { el.current.currentTime = s; el.current.play().catch(() => {}); } };
  return (
    <div className="st-watch">
      <div className="st-stack">
        {earlier.length > 0 && (
          <Select label="Version" className="st-version" value={old?.path ?? ''} onChange={(e) => setPick(e.target.value)}
            options={[...(latest ? [{value: '', label: `Latest · ${ago(latest.mtime)}`}] : []),
              ...earlier.map((d, i) => ({value: d.path, label: `${new Date(d.at).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'})} · ${d.mode}${i === 0 && !latest ? ' (latest kept)' : ''}`}))]} />
        )}
        {old ? (
          <Alert variant="neutral" title={`Earlier ${old.mode} from ${ago(old.at)}`}>
            For comparing only. Comments and approval go to the latest render{latest ? '' : ', once there is one'}.
          </Alert>
        ) : <StaleDraftNote ctx={ctx} />}
        <video ref={el} className="st-player" src={api.file(ctx.channel, file.path, file.mtime)} controls preload="metadata" onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} />
        <div className="st-row">
          <Text variant="body-s" tone="secondary">{file.path}</Text>
          <span className="st-grow" />
          {!old && <Status value={render.status} />}
        </div>
        {!old && <>
        <TalkPill d={talk} target={`comment at ${secs(pin.current.time)}${pin.current.scene ? ` (${pin.current.scene})` : ''}`} />
        <StandardNote standard={render.standard} />
        <Decide ctx={ctx} kind="step" id="render" state={render.status} blocked={standardBlock(render.standard) ?? staleBlock(ctx)} />
        <CommentBox key={now?.id} channel={ctx.channel} slug={ctx.slug} target={{step: 'render', lang, time: +t.toFixed(1), scene: now?.id}} onDone={ctx.upsertComment}
          placeholder={`Comment at ${secs(t)}${now ? ` (${now.id})` : ''}. Pause first to pin the moment${talk.supported ? ', or hold V and talk' : ''}.`} />
        </>}
        {timed.length > 0 && (
          <ul className="st-timed">
            {timed.map((c) => (
              <li key={c.id}><button className="st-linkish" onClick={() => seek(c.time!)}>{clock(c.time!)}</button> <Text variant="body-s">{c.text}</Text> <Text variant="caption" tone="secondary">{c.status}</Text></li>
            ))}
          </ul>
        )}
      </div>
      {!old && <nav className="st-timeline" aria-label="Scenes in this render">
        <ol>
          {timeline.map((s) => (
            <li key={s.id}>
              <button className={`st-tl${now?.id === s.id ? ' is-now' : ''}`} aria-current={now?.id === s.id ? 'true' : undefined} onClick={() => seek(s.from + 0.01)}>
                <span className="st-tl-time">{clock(s.from)}</span><span className="st-tl-id">{s.id}</span>
                {s.status !== 'none' && <Status value={s.status} compact />}
              </button>
            </li>
          ))}
        </ol>
        {!timeline.length && <Text variant="caption" tone="secondary">Scene times come from the render plan (out/&lt;slug&gt;/&lt;lang&gt;/plan.json).</Text>}
      </nav>}
    </div>
  );
}

/** The draft for this language was rendered before something upstream changed: say what, and offer the rerun. */
export function StaleDraftNote({ctx, inRender}: {ctx: VideoCtx; inRender?: boolean}) {
  const id = ctx.video.staleDraft?.[ctx.lang];
  if (!id) return null;
  const name = ctx.video.steps.find((s) => s.id === id)?.name ?? id;
  return (
    <Alert variant="warning" title={`Old draft: ${name} changed after it was rendered`}
      action={inRender ? undefined : <Button size="sm" variant="secondary" onClick={() => ctx.open('steps', 'render')}>Go to Render</Button>}>
      This video does not show the latest changes. {ctx.video.autopilot && ctx.video.autopilot.status !== 'stopped' ? 'Autopilot renders it again once the steps before Render are done.' : 'Run the steps before Render, then Render again.'}
    </Alert>
  );
}

/** Approving an old draft would sign off on a video that no longer matches the steps: why Approve is off. */
export const staleBlock = (ctx: VideoCtx): string | undefined =>
  ctx.video.staleDraft?.[ctx.lang] ? 'This draft is older than the steps before it: render it again first' : undefined;
