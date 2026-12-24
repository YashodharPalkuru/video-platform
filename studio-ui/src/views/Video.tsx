/**
 * A video: the step rail (from the files), the clicked step's details (its outputs, its tools, its live log), and the
 * conversation with Claude. Video-wide things sit in the header: Watch, Running (every job and its log), and ⋯.
 */
import type React from 'react';
import {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import type {ChatBlock, ChatMessage, ChannelSettings, PickOption, ShowItem, StepDetail, ToolJob, VideoView} from '../../../src/studio/api-types';
import {YouTubeCard, YouTubeSheet} from '../parts/YouTubeVideo';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {Composer, modelName} from '../parts/Composer';
import {NowBar, Worked, Working} from '../parts/Progress';
import {Files, useUploads} from '../parts/uploads';
import {agentOf} from '../parts/models';
import {InboxCards, useInbox} from '../parts/Inbox';
import {Markdown} from '../parts/Markdown';
import {Icon} from '../icons';
import {clock, jobNote, pickNote} from '../format';
import {shotAt} from '../../../src/explainer/moment';
import {redoAfter} from '../../../src/explainer/progress';
import {watchVideo} from '../notify';
import {go, href, useRoute} from '../route';
import {PanelSheet} from '../parts/Panel';
import {ImagesBoard} from '../parts/ImagesBoard';
import {Picker} from '../parts/Picker';
import {FitStrip, SetupPanel, useLibraryOnce, useSetup} from '../parts/SetupPanel';
import {choiceTitles} from '../../../src/templates/choices';
import {ShotStylePicks} from '../parts/StylePicks';
import type {PanelRef} from '../../../src/studio/api-types';

/** The lead as the owner knows it. */
const leadName = (lead = 'account') => ({claude: 'Claude', codex: 'ChatGPT', agy: 'Gemini', gemini: 'Gemini'})[agentOf(lead) as string] ?? 'The lead';
/** Block paths are relative to the video folder; the file API wants them relative to the channel. */
const inFolder = (folder: string, p: string) => {
  const out: string[] = [];
  for (const x of `${folder}/${p}`.split('/')) { if (x === '..') out.pop(); else if (x && x !== '.') out.push(x); }
  return out.join('/');
};
const kindOf = (p: string, k?: string) => k ?? (/\.(mp4|mov|webm)$/i.test(p) ? 'video' : /\.(mp3|wav|m4a)$/i.test(p) ? 'audio' : 'image');

export function Video({channel, slug}: {channel: string; slug: string}) {
  const {toast, title, reload} = useStudio();
  const [v, setV] = useState<VideoView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [settings, setSettings] = useState<ChannelSettings | null>(null);
  const [about, setAbout] = useState<string | undefined>();
  const [zoom, setZoom] = useState<string | null>(null);
  // Words not sent yet are kept in this browser, so leaving the page does not lose them.
  const draftKey = `studio.draft.${channel}/${slug}`;
  const [draft, setDraft] = useState(() => { try { return localStorage.getItem(draftKey) ?? ''; } catch { return ''; } });
  useEffect(() => { try { if (draft) localStorage.setItem(draftKey, draft); else localStorage.removeItem(draftKey); } catch { /* private mode */ } }, [draft, draftKey]);
  const uploads = useUploads(channel, slug);
  const [board, setBoard] = useState(false);
  const [sheet, setSheet] = useState<PanelRef | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  // The jobs, tools and YouTube lane opens from the Tools button: on a desktop in the middle column (remembered),
  // on a phone or tablet as a sheet.
  const wide = useWide();
  // Desktop: Steps | Details (a step, or the tools) | Chat. Both edges drag; the widths are remembered.
  const [laneW, setLaneW] = useState(() => clampLane(Number(localStorage.getItem(LANE_KEY)) || LANE_DEFAULT));
  useEffect(() => { localStorage.setItem(LANE_KEY, String(laneW)); }, [laneW]);
  const [railW, setRailW] = useState(() => clampRail(Number(localStorage.getItem(RAIL_KEY)) || RAIL_DEFAULT));
  useEffect(() => { localStorage.setItem(RAIL_KEY, String(railW)); }, [railW]);
  // On a phone or tablet the steps are one button; it opens the list as a sheet, on the step that is going on.
  const [steps, setSteps] = useState(false);
  const railRef = useRef<HTMLElement>(null), stepsBtn = useRef<HTMLButtonElement>(null);
  const closeSteps = () => { setSteps(false); stepsBtn.current?.focus(); };
  useEffect(() => {
    if (!steps) return;
    const r = railRef.current;
    (r?.querySelector<HTMLElement>('.step[aria-current]') ?? r?.querySelector<HTMLElement>('.step'))?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') closeSteps(); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [steps]);
  const setup = useSetup(channel, slug, v?.updated);
  // Right after the topic the library opens once on what suits it; not over a topic still to pick, or words being typed.
  const [library, setLibrary] = useState(false), noStory = !!v && v.steps.every((x) => (x.id !== 'story' && x.id !== 'shots') || x.state !== 'done');
  const topicAsked = !![...(v?.chat.messages ?? [])].reverse().find((x) => x.role === 'claude')?.blocks?.some((b) => b.kind === 'pick' && b.step === 'topic' && !b.picked);
  useLibraryOnce(slug, setup, noStory && !v?.dropped, topicAsked || !!draft || !!sheet || !!zoom || board, () => setLibrary(true));
  const end = useRef<HTMLDivElement>(null);
  const load = useCallback(() => api.video(channel, slug).then((x) => { setV(x); setErr(null); title(x.title); }, (e) => setErr(errText(e))), [channel, slug, title]);
  useEffect(() => { void load(); api.settings(channel).then(setSettings, () => {}); }, [load, channel]);
  const live = !!v && (v.busy || v.jobs.some((j) => j.status === 'running' || j.status === 'queued'));
  useEffect(() => { const t = setInterval(load, live ? 1500 : 6000); return () => clearInterval(t); }, [load, live]);
  // The chat stays on its last line while the owner is there: new messages, and pictures and cards that load later.
  // While they read further up it leaves them alone, and a button leads back.
  const [atEnd, setAtEnd] = useState(true), stay = useRef(true), msgs = useRef<HTMLDivElement>(null), bottom = useRef<HTMLDivElement>(null);
  // Above the message box, which covers the foot of the page.
  const toEnd = (behavior: ScrollBehavior = 'auto') => { const e = end.current; if (!e) return; e.style.scrollMarginBottom = `${bottom.current?.offsetHeight ?? 0}px`; e.scrollIntoView({behavior, block: 'end'}); };
  const loaded = !!v;
  useEffect(() => {
    if (!loaded || !end.current || !msgs.current) return;
    const grew = new ResizeObserver(() => { if (stay.current) toEnd(); });
    grew.observe(msgs.current);
    if (bottom.current) grew.observe(bottom.current);
    // Under the message box does not count as seen.
    const seen = new IntersectionObserver(([e]) => { stay.current = e.isIntersecting; setAtEnd(e.isIntersecting); }, {rootMargin: '0px 0px -90px 0px'});
    seen.observe(end.current);
    return () => { grew.disconnect(); seen.disconnect(); };
  }, [loaded]);
  useEffect(() => () => title(undefined), [title]);
  useEffect(() => watchVideo(channel, slug, reload), [channel, slug, reload]);
  // What this video's lead is asking for (and what no single video asked for), read again when its work starts or ends.
  const inbox = useInbox(channel, live);
  const asks = (inbox.box?.waiting ?? []).filter((i) => !i.slug || i.slug === slug);

  if (err && !v) return <div className="page"><h1>Video not found</h1><p className="muted">{err}</p></div>;
  if (!v) return <div className="empty">Loading…</div>;
  const file = (p: string) => api.file(channel, inFolder(v.files.folder, p), v.updated);
  const act = async (f: () => Promise<unknown>) => { try { await f(); await load(); reload(); } catch (e) { toast(errText(e), true); await load(); } };
  // A refused message stays in the box (the composer puts it back when this throws).
  const send = async (text: string) => { try { stay.current = true; await api.chat(channel, slug, text, about, uploads.ids); uploads.sent(); setAbout(undefined); await load(); reload(); } catch (e) { toast(errText(e), true); throw e; } };
  const lastClaude = [...v.chat.messages].reverse().find((m) => m.role === 'claude');
  // This video's lead (kept once it started), else the channel's for a video not started yet.
  const lead = v.chat.lead ?? settings?.models.chat ?? 'account';
  const who = leadName(lead), thinking = v.busy && lastClaude?.status === 'thinking' ? lastClaude : undefined;
  const waitingStep = lastClaude?.status === 'done' ? lastClaude.blocks?.find((b) => b.kind === 'pick' && !b.picked) : undefined;
  const waits = (id: string) => waitingStep?.kind === 'pick' && (waitingStep.step ?? id) === id;
  const lastRound = v.chat.messages.map((m) => !!m.round).lastIndexOf(true);
  const round = v.chat.messages.filter((m) => m.round).length + 1;
  // Steps behind the current one: the bar and "Step N of M" agree.
  const done = (() => { const k = v.steps.findIndex((x) => x.state !== 'done' || x.stale); return k < 0 ? v.steps.length : k; })();
  const shotsMade = v.steps.find((x) => x.id === 'shots')?.state === 'done';
  // Work done outside this chat: say where it stands, not how to begin.
  const nowAt = v.steps[done], next = done ? nowAt?.name : undefined;
  const comment = (t: string) => { setAbout(t); setTimeout(() => document.getElementById('msg')?.focus(), 50); };

  return (
    <div className={`video${sel ? ' pane-open' : ' pane-closed'}`} style={{'--lane-w': `${laneW}px`, '--rail-w': `${railW}px`} as React.CSSProperties}>
      <aside className={`rail${steps ? ' open' : ''}`} id="steps" aria-label="Steps of this video" ref={railRef} onClick={(e) => { if ((e.target as HTMLElement).closest('.step:not([aria-disabled])')) setSteps(false); }}>
        <div className="rail-sheet"><h2>Steps</h2><button className="round" aria-label="Close the steps" onClick={closeSteps}>✕</button></div>
        <div className="rail-title">{v.title}</div>
        <div className="head"><span className="mono">Progress</span>{round > 1 ? <span className="mono sm round-n">Round {round}</span> : null}</div>
        <div className="progress" role="progressbar" aria-label="Steps done" aria-valuemin={0} aria-valuemax={v.steps.length} aria-valuenow={done}><span style={{width: `${Math.round(done / v.steps.length * 100)}%`}} /></div>
        <button className={`step set-up${sel === 'setup' ? ' sel' : ''}`} aria-expanded={sel === 'setup'} onClick={() => setSel(sel === 'setup' ? null : 'setup')}>
          <span className="n"><Icon name="gear" size={13} /></span>
          <span className="t"><div><span className="name">Set-up</span></div><span className="d">{setup.s && setup.lib ? setup.s.template?.title ?? choiceTitles(setup.s.choices, setup.lib).filter((x) => x.key === 'format' || x.key === 'style').map((x) => x.title).join(', ') : 'What it is made with'}</span></span>
        </button>
        {v.steps.map((s, i) => {
          // A step not reached yet has nothing to show: locked until the one before it is done.
          const locked = s.state === 'later' && !s.stale;
          const after = locked ? v.steps.slice(0, i).reverse().find((x) => x.state !== 'done') ?? v.steps[i - 1] : undefined;
          // Done in an earlier round, but a step above it is open again: it gets redone after that one. In the first round
          // it was only made early (a brief that says "no music"): nothing to redo.
          const earlier = round > 1 ? redoAfter(v.steps, i) : undefined;
          return (
          <button key={s.id} className={`step ${s.stale ? 'stale' : s.state}${sel === s.id ? ' sel' : ''}${locked ? ' locked' : ''}${earlier ? ' earlier' : ''}`} onClick={() => { if (locked) return; setSel(sel === s.id ? null : s.id); }}
            aria-disabled={locked || undefined} title={locked && after ? `Opens after ${after.name}` : undefined}
            aria-current={s.state === 'now' ? 'step' : undefined} aria-expanded={locked ? undefined : sel === s.id}>
            <span className="n">{s.stale || earlier ? '↺' : s.skip ? '–' : s.state === 'done' ? <Icon name="check" size={13} /> : i + 1}</span>
            <span className="t">
              <div><span className="name">{s.name}</span><span className="mono sm">{s.stale ? 'Out of date' : s.check ? 'Look at this' : s.state === 'now' && waitingStep ? 'Your turn' : s.kind === 'you' ? 'You pick' : 'Auto'}</span></div>
              {s.running ? <span className="d run"><span className="dot live" /> {s.running}</span> : s.skip && !s.stale ? <span className="d">{s.detail}</span> : locked && after ? (after.state === 'now' ? <span className="d">Opens after {after.name}</span> : null) : earlier ? <span className="d">Redo after {earlier.name}</span> : s.check ? <span className="d">{s.check}</span> : s.detail ? <span className="d">{s.detail}</span> : null}
            </span>
            {s.state === 'now' && waits(s.id) ? <span className="dot red wait" aria-label="waiting for you" /> : null}
          </button>
        ); })}
      </aside>
      <Grip label="Resize the steps" value={railW} min={RAIL_MIN} max={RAIL_MAX} reset={RAIL_DEFAULT} set={(w) => setRailW(clampRail(w))} dir={1} className="rail-grip" />

      {steps ? <div className="steps-scrim" onClick={closeSteps} aria-hidden="true" /> : null}
      <div className="v-title"><span className="t">{v.title}</span>
        <button className="steps-btn" ref={stepsBtn} aria-expanded={steps} aria-controls="steps" onClick={() => setSteps(true)}>
          {nowAt ? <span><b>Step {done + 1} of {v.steps.length}</b> · {nowAt.name}{waitingStep ? ' · Your turn' : ''}{round > 1 ? ` · Round ${round}` : ''}</span> : <span><b>All {v.steps.length} steps done</b>{round > 1 ? ` · Round ${round}` : ''}</span>}
          <Icon name="down" size={16} /></button></div>
      <main className="work">
        {v.dropped ? (
          <div className="dropped-bar"><span>Dropped {new Date(v.dropped.at).toLocaleDateString()}{v.dropped.reason ? `: ${v.dropped.reason}` : ''}. It is hidden from Home and the library.</span>
            <button className="btn sm" onClick={() => void act(() => api.drop(channel, slug, false))}>Restore</button></div>
        ) : null}
        <div className="msgs" aria-live="polite" ref={msgs}>
          {v.chat.messages.length === 0 ? <div className="claude muted">{next ? `Next: ${next}. Say "go on" and I start there, or say what to change.` : done ? 'All steps are done. Say what to change.' : "Say what this video should explain and I'll start."}</div> : null}
          {v.chat.messages.map((m, k) => <Message key={m.id} m={m} v={v} file={file} zoom={setZoom} busy={v.busy} replaced={k < lastRound} who={who} step={nowAt?.name} last={m === lastClaude}
            onGoOn={() => void act(() => api.chat(channel, slug, 'Go on.'))}
            onEdit={() => void act(async () => { await api.dropQueued(channel, slug, m.id); setDraft((d) => [m.text, d].filter(Boolean).join('\n\n')); if (m.about) setAbout(m.about); document.getElementById('msg')?.focus(); })}
            onPick={(i, o) => act(() => api.pick(channel, slug, m.id, i, o.id))}
            onTakeOver={(lead) => act(() => api.takeOver(channel, slug, m.id, lead))}
            onRetry={(id) => act(() => api.retryJob(channel, id))}
            onQueued={(id, how) => { if (how === 'send' && v.busy && !confirm('Stop the current answer and send this message now?')) return; void act(() => how === 'send' ? api.sendQueued(channel, slug, id) : api.dropQueued(channel, slug, id)); }}
            onPublish={(i, body) => act(async () => { await api.publish(channel, slug, {message: m.id, block: i, ...body}); toast('Uploading privately to YouTube'); })} />)}
          <div ref={end} />
        </div>
        <div className="bottom" ref={bottom}>
          {atEnd ? null : <button className="to-end" onClick={() => toEnd('smooth')}><Icon name="down" size={16} />Latest</button>}
          <NowBar jobs={v.jobs} lead={thinking && !atEnd ? {who, m: thinking} : undefined} onLead={() => toEnd('smooth')} onStop={(id) => void act(() => api.stopJob(id))} />
          {asks.length ? <div className="asks"><InboxCards channel={channel} items={asks} onChange={(b) => { if (b) inbox.setBox(b); else inbox.load(); void load(); }} /></div> : null}
          {(() => { const im = v.steps.find((x) => x.id === 'images'); return im?.state === 'now' && /review them/.test(im.detail ?? '') ? (
            <div className="board-cta"><span>The images are ready. Look through them shot by shot before the build.</span>
              <button className="btn inv sm" onClick={() => setBoard(true)}>Review the images</button></div>) : null; })()}
          {shotsMade || sel === 'setup' || waitingStep ? null : <FitStrip slug={slug} setup={setup} early={noStory && !topicAsked} onOpen={() => setLibrary(true)} />}
          <Composer placeholder={v.busy ? (agentOf(lead) === 'claude' ? 'Add to this answer…' : `Goes when ${who} is done…`) : 'Message, or say what to change…'} onSend={send} busy={v.busy}
            onStop={() => void act(() => api.stop(channel, slug))} model={modelName(lead)} about={about} onClearAbout={() => setAbout(undefined)} value={draft} onValue={setDraft} uploads={uploads} />
        </div>
      </main>

      <Grip label="Resize the details" value={laneW} min={LANE_MIN} max={LANE_MAX} reset={LANE_DEFAULT} set={(w) => setLaneW(clampLane(w))} dir={wide ? 1 : -1} className="lane-grip" />
      {sel ? <div className="sheet-scrim" onClick={() => setSel(null)} aria-hidden="true" /> : null}
      {sel === 'setup' ? <SetupPanel channel={channel} slug={slug} setup={setup} shotsMade={shotsMade} onLibrary={() => setLibrary(true)} onClose={() => setSel(null)} onSaved={() => void act(async () => undefined)} /> : sel ? <StepPanel key={sel} v={v} channel={channel} slug={slug} step={sel} file={(p) => api.file(channel, p, v.updated)} zoom={setZoom} onClose={() => setSel(null)}
        onKeep={() => act(async () => { await api.keepStep(channel, slug, sel); })}
        onRedo={() => act(async () => { await api.redoStep(channel, slug, sel); setSel(null); })}
        onVoice={() => act(async () => { await api.tool(channel, slug, 'voice'); })} onBoard={() => setBoard(true)}
        act={act} comment={comment} openPanel={setSheet} /> : null}
      <VideoActions v={v} channel={channel} slug={slug} act={act} comment={comment} zoom={setZoom} openPanel={setSheet} openStep={setSel} />
      {library ? <Picker channel={channel} slug={slug} setup={setup} shotsMade={shotsMade} onClose={() => setLibrary(false)} onSaved={() => void act(async () => undefined)} /> : null}
      {sheet ? <PanelSheet channel={channel} slug={slug} p={sheet} onClose={() => setSheet(null)} onRan={() => void load()} /> : null}
      {board ? <ImagesBoard channel={channel} slug={slug} updated={v.updated} file={(p) => api.file(channel, p, v.updated)} zoom={setZoom} onClose={() => setBoard(false)}
        onAsk={(t) => { setDraft(t); setBoard(false); setSel(null); setTimeout(() => document.getElementById('msg')?.focus(), 50); }} /> : null}
      {zoom ? <Lightbox src={zoom} onClose={() => setZoom(null)} /> : null}
    </div>
  );
}

/** What a studio job reported: one line, its log and what the lead was told behind "Details". */
function JobNote({title, detail}: {title: string; detail: string}) {
  return detail ? <details className="job-note"><summary>{title} <span className="more">Details</span></summary><pre>{detail}</pre></details> : <span>{title}</span>;
}

/** The lead's plan ran out here: one button for each AI that can carry on, until one does or the talk goes on. */
function TakeOver({m, v, busy, onTakeOver}: {m: ChatMessage; v: VideoView; busy: boolean; onTakeOver: (lead: string) => void}) {
  const later = v.chat.messages.slice(v.chat.messages.indexOf(m) + 1).some((x) => x.role === 'claude' || x.limit);
  if (!m.limit || m.limit.taken || later) return null;
  return <div className="take-over">{m.limit.others.map((o) => <button key={o.lead} className="btn sm" disabled={busy} onClick={() => onTakeOver(o.lead)}>Carry on with {o.label}</button>)}</div>;
}

function Message({m, v, file, zoom, busy, onPick, onPublish, onRetry, onTakeOver, onQueued, replaced, who, step, last, onGoOn, onEdit}: {m: ChatMessage; who: string; step?: string; last: boolean; onGoOn: () => void; onEdit: () => void; onTakeOver: (lead: string) => void; v: VideoView; file: (p: string) => string; zoom: (u: string) => void; busy: boolean; onRetry: (job: string) => void; onQueued: (id: string, how: 'send' | 'drop') => void; replaced?: boolean;
  onPick: (block: number, o: PickOption) => void; onPublish: (block: number, b: {title: string; description: string; tags: string[]; thumbnail?: string; schedule?: string; playlist?: string}) => void}) {
  const retry = m.job && v.jobs.some((j) => j.id === m.job && j.retry)
    ? <button className="btn sm" style={{marginLeft: 8}} onClick={() => onRetry(m.job!)}>Retry</button> : null;
  if (m.round) return <div className="round-divider" role="separator"><span className="mono">{m.text}</span></div>;
  // Not the page's own file address: that changes with every update and would restart a player.
  const {channel} = useRoute();
  const files = m.files?.length ? <Files files={m.files} src={(p) => api.file(channel!, inFolder(v.files.folder, p))} zoom={zoom} /> : null;
  const job = m.role === 'claude' ? undefined : jobNote(m.text);
  const note = job ? <JobNote {...job} /> : null;
  if (m.role === 'you' && m.queued) return (
    <div className="you queued">{files}{m.about ? <span className="at">{m.about}</span> : null}{note ?? m.text}
      <div className="q-row"><span className="mono sm">{busy ? `Waiting: goes when ${who} is done` : 'Not sent yet'}</span>
        <button className="btn sm" onClick={() => onQueued(m.id, 'send')}>Send now</button>
        {note || files ? null : <button className="btn sm ghost" onClick={onEdit}>Edit</button>}
        <button className="btn sm ghost" onClick={() => onQueued(m.id, 'drop')}>Remove</button></div>
    </div>
  );
  if (note) return <div className={`studio-note${replaced ? ' replaced' : ''}`}><span className="dot" />{note}{retry}</div>;
  const pick = pickNote(m.text);
  if (m.role === 'you' && pick) return <div className={`you${replaced ? ' replaced' : ''}`}><JobNote {...pick} /></div>;
  if (m.role === 'you') return <div className={`you${replaced ? ' replaced' : ''}`}>{files}{m.about ? <span className="at">{m.about}</span> : null}{m.text}{m.added ? <span className="mono sm added">{m.taken ? `${who} read this while working` : busy ? `Sent. ${who} reads it after the current action` : 'Added while the lead worked'}</span> : null}{retry ? <div style={{marginTop: 8}}>{retry}</div> : null}</div>;
  const offer = <TakeOver m={m} v={v} busy={busy} onTakeOver={onTakeOver} />;
  if (m.role === 'studio') return <div className="studio-note"><span className="dot" />{m.text}{retry}{m.limit ? offer : null}</div>;
  return (
    <div className={`claude${replaced ? ' replaced' : ''}`}>
      {m.text ? <div className="md"><Markdown text={m.text} /></div> : null}
      {m.status === 'thinking' ? <Working m={m} who={who} step={step} waiting={v.chat.messages.filter((x) => x.queued).length} /> : null}
      {m.limit ? offer : m.status === 'failed' ? <div className="failed">This answer stopped.{last && !busy ? <button className="btn sm" onClick={onGoOn}>Go on</button> : null}</div> : null}
      {m.billed && m.costUsd !== undefined ? <div className={`mono sm billed${m.costUsd >= 1 ? ' high' : ''}`}>${m.costUsd.toFixed(2)} on your Claude API key{m.costUsd >= 1 ? ' · a costly answer: long chats reread the whole video each time' : ''}</div> : null}
      {m.blocks?.map((b, i) => <Block key={i} b={b} i={i} v={v} file={file} zoom={zoom} busy={busy} onPick={onPick} onPublish={onPublish}
        replaced={replaced} stale={b.kind === 'pick' && !!b.step && v.chat.messages.slice(v.chat.messages.indexOf(m) + 1).some((x) => x.blocks?.some((y) => y.kind === 'pick' && y.step === b.step))} />)}
      {m.status === 'thinking' ? null : <Worked m={m} />}
    </div>
  );
}

function Block({b, i, v, file, zoom, busy, onPick, onPublish, stale: newer, replaced}: {b: ChatBlock; i: number; v: VideoView; file: (p: string) => string; zoom: (u: string) => void; busy: boolean; stale?: boolean; replaced?: boolean;
  onPick: (block: number, o: PickOption) => void; onPublish: (block: number, x: {title: string; description: string; tags: string[]; thumbnail?: string; schedule?: string; playlist?: string}) => void}) {
  const [sending, setSending] = useState<string | null>(null);
  if (b.kind === 'show') return <Show items={b.items} file={file} zoom={zoom} />;
  if (b.kind === 'run') {
    const j = v.jobs.find((x) => x.id === b.job);
    // Once it ended, its report below ("Done: …") says so; an old job is no longer in the list at all.
    if (b.job && !b.error && (!j || (j.status !== 'running' && j.status !== 'queued'))) return null;
    // While it runs, the line above the message box shows it.
    if (j) return null;
    return <div className="studio-note run-note"><span className="dot" />{b.error ? `Could not start ${b.tool}: ${b.error}` : `Starting ${b.tool}…`}</div>;
  }
  if (b.kind === 'publish') return <Publish b={b} file={file} hasVideo={!!v.files.video} blocked={v.uploadBlocked} onSend={(x) => onPublish(i, x)} />;
  if (b.kind === 'shorts') return <ShortsCard v={v} ids={b.ids} stale={!!(newer || replaced)} />;
  const letters = 'ABCDEF';
  const stale = newer || replaced;
  return (
    <div className="group" data-step={b.step}>
      {b.question ? <div className="q">{b.question}</div> : null}
      {stale && !b.picked ? <span className="mono sm">{replaced ? 'Replaced: the video went back to an earlier step after this' : 'A newer card below replaced these options'}</span> : null}
      <div className="cards">
        {b.options.map((o, k) => {
          const chosen = b.picked === o.id;
          return (
            <div key={o.id} className={`card${chosen ? ' chosen' : b.picked || stale ? ' dim' : ''}`}>
              <span className="mono sm">{letters[k]}{o.recommended ? ' · recommended' : ''}{chosen ? ' · picked' : ''}</span>
              {o.image ? <button className="pic" aria-label={`Open picture: ${o.title}`} onClick={() => zoom(file(o.image!))}><img src={file(o.image)} alt="" loading="lazy" /></button> : null}
              {o.video ? <video src={file(o.video)} controls preload="metadata" playsInline /> : null}
              <h2>{o.title}</h2>
              {o.body ? <p>{o.body}</p> : null}
              {o.audio ? <audio src={file(o.audio)} controls preload="metadata" /> : null}
              {o.note ? <span className="mono sm">{o.note}</span> : null}
              {o.voice && !b.picked && !stale ? <span className="mono sm">{o.voice === 'mac-draft' ? 'Picking makes a free draft voice on this Mac (testing only)' : 'Picking makes the full voice (paid)'}</span> : null}
              {o.sample && !b.picked && !stale ? <span className="mono sm">Picking makes {o.sample.voices.length} short sample{o.sample.voices.length > 1 ? 's' : ''} of your script (paid, {o.sample.text.length * o.sample.voices.length} characters)</span> : null}
              {o.music && !b.picked && !stale ? <span className="mono sm">Picking makes this track with ElevenLabs Music (paid)</span> : null}
              {o.shorts && !b.picked && !stale ? <span className="mono sm">{o.shorts === 'draft' ? 'Picking makes the Shorts with a free draft voice on this Mac (testing only)' : 'Picking makes the Shorts; new words are read in the video\'s voice (paid)'}</span> : null}
              {o.format && !b.picked && !stale ? <span className="mono sm">Picking sets up this format for the video</span> : null}
              {o.audit && !b.picked && !stale ? <span className="mono sm">{o.audit} round{o.audit > 1 ? 's' : ''} of fixes, then a last scoring round · 3 auditors each, on your Claude plan</span> : null}
              {!b.picked && !stale ? (
                <button className={`btn${o.recommended ? ' red' : ''}`} disabled={!!sending}
                  onClick={() => { if (o.voice && o.voice !== 'mac-draft' && !confirm(`Make the full voice with "${o.title}"? This uses your ElevenLabs credits.`)) return;
                    if (o.sample && !confirm(`Make ${o.sample.voices.length} voice sample${o.sample.voices.length > 1 ? 's' : ''}? This uses about ${o.sample.text.length * o.sample.voices.length} ElevenLabs credits.`)) return;
                    if (o.shorts === 'voice' && !confirm('Make these Shorts? New words are read in the video\'s voice, which uses your ElevenLabs credits.')) return;
                    if (o.music && !confirm(`Make a new track with ElevenLabs Music ("${o.title}")? This uses your ElevenLabs credits.`)) return; setSending(o.id); onPick(i, o); }}>
                  {sending === o.id ? 'Sending…' : o.approve ? 'Approve' : 'Pick this'}
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Show({items, file, zoom}: {items: ShowItem[]; file: (p: string) => string; zoom: (u: string) => void}) {
  return (
    <div className={`show${items.length === 1 ? ' one' : ''}`}>
      {items.map((it, k) => {
        const u = file(it.path);
        const kind = kindOf(it.path, it.kind);
        return (
          <figure key={k}>
            {kind === 'video' ? <video src={u} controls preload="metadata" playsInline /> : kind === 'audio' ? <audio src={u} controls preload="metadata" /> : <button className="pic" aria-label={`Open picture${it.caption ? `: ${it.caption}` : ''}`} onClick={() => zoom(u)}><img src={u} alt={it.caption ?? ''} loading="lazy" /></button>}
            {it.caption ? <figcaption>{it.caption}</figcaption> : null}
          </figure>
        );
      })}
    </div>
  );
}

function Publish({b, file, hasVideo, blocked, onSend}: {b: Extract<ChatBlock, {kind: 'publish'}>; file: (p: string) => string; hasVideo: boolean; blocked?: string;
  onSend: (x: {title: string; description: string; tags: string[]; thumbnail?: string; schedule?: string; playlist?: string}) => void}) {
  const [t, setT] = useState(b.title);
  const [d, setD] = useState(b.description);
  const [tags, setTags] = useState(b.tags.join(', '));
  const [thumb, setThumb] = useState(b.thumbnails[0]);
  const [when, setWhen] = useState(b.schedule ? toLocal(b.schedule) : '');
  const sent = b.sent;
  const [clicked, setClicked] = useState(false);
  return (
    <div className="pub">
      <span className="mono">Publish to YouTube</span>
      <div className="field"><label className="mono sm" htmlFor="pt">Title · {t.length}/100</label><input id="pt" className="input" value={t} maxLength={100} onChange={(e) => setT(e.target.value)} disabled={!!sent} /></div>
      {b.thumbnails.length ? (
        <div className="field"><span className="mono sm">Thumbnail</span>
          <div className="thumbs">{b.thumbnails.map((p) => <button key={p} aria-pressed={thumb === p} onClick={() => setThumb(p)} disabled={!!sent} aria-label={`Thumbnail ${p}`}><img src={file(p)} alt="" /></button>)}</div>
        </div>
      ) : null}
      <div className="field"><label className="mono sm" htmlFor="pd">Description</label><textarea id="pd" className="input" value={d} onChange={(e) => setD(e.target.value)} disabled={!!sent} /></div>
      <div className="field"><label className="mono sm" htmlFor="pg">Tags, comma separated</label><input id="pg" className="input" value={tags} onChange={(e) => setTags(e.target.value)} disabled={!!sent} /></div>
      <div className="field"><label className="mono sm" htmlFor="pw">Go public at (optional; empty = stays private for your last look)</label><input id="pw" type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} disabled={!!sent} /></div>
      {sent ? <div className="studio-note"><span className="dot" />Sent {new Date(sent.at).toLocaleString()}{sent.schedule ? `, public at ${new Date(sent.schedule).toLocaleString()}` : ', private'}. Progress is under Running for you.</div> : (
        <div className="row">
          <button className="btn red" disabled={!hasVideo || !!blocked || !t.trim() || clicked} onClick={() => {
            if (!confirm(when ? `Upload to YouTube now, public at ${new Date(when).toLocaleString()}?` : 'Upload to YouTube now, as a private video?')) return;
            setClicked(true); setTimeout(() => setClicked(false), 8000);
            onSend({title: t.trim(), description: d, tags: tags.split(',').map((x) => x.trim()).filter(Boolean), thumbnail: thumb, schedule: when ? new Date(when).toISOString() : undefined, playlist: b.playlist});
          }}>{clicked ? 'Sending…' : 'Upload'}</button>
          {!hasVideo ? <span className="muted" style={{fontSize: 13}}>Build the final video first.</span> : blocked ? <span className="muted" style={{fontSize: 13}}>{blocked}</span> : null}
        </div>
      )}
    </div>
  );
}
/** One Short in the Shorts box: watch it, pick when it goes public (empty = stays private), upload. */
function ShortRow({s, href, blocked, onUpload}: {s: VideoView['shorts'][number]; href: string; blocked?: string; onUpload: (schedule?: string) => Promise<boolean>}) {
  const [when, setWhen] = useState('');
  // One click: the button stays off from the click until the studio says the upload finished or failed.
  const [clicked, setClicked] = useState(false);
  useEffect(() => { if (!s.sending) setClicked(false); }, [s.sending]);
  return (
    <div className="kv">
      <span>{s.title} <span className="muted">{clock(s.seconds)}</span></span>
      {s.file ? (s.uploaded ? <span className="row"><span className="mono sm">Uploaded</span>{s.url ? <a className="btn sm ghost" href={s.url} target="_blank" rel="noreferrer">Open in YouTube Studio</a> : null}</span>
        : s.sending || clicked ? <span className="row"><span className="dot live" /><span className="mono sm">Uploading…</span></span>
        : <span className="row"><a className="btn sm ghost" href={href} target="_blank" rel="noreferrer">Watch</a>
          <input type="datetime-local" className="input" aria-label={`Go public at (${s.title})`} title="Go public at (optional; empty = stays private)" value={when} onChange={(e) => setWhen(e.target.value)} />
          <button className="btn sm" disabled={!!blocked} title={blocked} onClick={() => {
            if (!confirm(when ? `Upload "${s.title}" now, public at ${new Date(when).toLocaleString()}?` : `Upload "${s.title}" to YouTube as a private Short?`)) return;
            setClicked(true);
            void onUpload(when ? new Date(when).toISOString() : undefined).then((ok) => { if (!ok) setClicked(false); });
          }}>Upload</button></span>)
        : <span className="mono sm">Not cut yet</span>}
    </div>
  );
}

/** "Upload the Shorts" in the chat: the owner picks which, and keep private or one a day; the click uploads them. */
function ShortsCard({v, ids, stale}: {v: VideoView; ids?: string[]; stale: boolean}) {
  const {channel} = useRoute();
  const {toast} = useStudio();
  const ready = v.shorts.filter((s) => s.file && (!ids || ids.includes(s.id)));
  const open = ready.filter((s) => !s.uploaded && !s.sending);
  const [pick, setPick] = useState<Set<string>>(() => new Set(open.map((s) => s.id)));
  const [how, setHow] = useState<'private' | 'spread'>('private');
  const [first, setFirst] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(18, 0, 0, 0); return toLocal(d.toISOString()); });
  const [busy, setBusy] = useState(false);
  if (!ready.length) return <div className="studio-note"><span className="dot" />No cut Shorts to upload yet: cut them first.</div>;
  const chosen = open.filter((s) => pick.has(s.id));
  return (
    <div className="group shorts-card" style={{border: '1px solid var(--line)', borderRadius: 12, padding: 12}}>
      <b>Upload {open.length ? `${open.length} Short${open.length === 1 ? '' : 's'}` : 'Shorts'} to YouTube</b>
      {ready.map((s) => (
        <label key={s.id} className="row" style={{justifyContent: 'space-between'}}>
          <span className="row" style={{gap: 8}}>
            <input type="checkbox" disabled={!!s.uploaded || s.sending || stale} checked={!!s.uploaded || s.sending || pick.has(s.id)}
              onChange={(e) => setPick((p) => { const n = new Set(p); if (e.target.checked) n.add(s.id); else n.delete(s.id); return n; })} />
            {s.title}
          </span>
          <span className="muted" style={{fontSize: 12}}>{s.uploaded ? 'On YouTube' : s.sending ? 'Uploading…' : clock(s.seconds)}</span>
        </label>
      ))}
      {open.length && !stale ? (<>
        <fieldset style={{border: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6}}>
          <legend className="muted" style={{fontSize: 12, padding: 0}}>After the upload</legend>
          <label className="row" style={{gap: 6}}><input type="radio" name={`how-${v.slug}`} checked={how === 'private'} onChange={() => setHow('private')} /> Keep private: release from YouTube › To do</label>
          <label className="row" style={{gap: 6}}><input type="radio" name={`how-${v.slug}`} checked={how === 'spread'} onChange={() => setHow('spread')} /> One a day, the first at
            <input className="input" type="datetime-local" aria-label="First release" style={{width: 'auto', padding: '4px 8px'}} value={first} disabled={how !== 'spread'} onChange={(e) => setFirst(e.target.value)} /></label>
        </fieldset>
        <div className="row">
          <button className="btn sm red" disabled={busy || !chosen.length || !channel || (how === 'spread' && !first)} onClick={async () => {
            setBusy(true);
            try {
              const t0 = how === 'spread' ? Date.parse(new Date(first).toISOString()) : 0;
              for (const [k, s] of chosen.entries()) await api.tool(channel!, v.slug, 'short-upload', {short: s.id, ...(t0 ? {schedule: new Date(t0 + k * 86_400_000).toISOString()} : {})});
              toast(`Uploading ${chosen.length} Short${chosen.length === 1 ? '' : 's'}: they show in YouTube › To do when done`);
            } catch (e) { toast(errText(e), true); } finally { setBusy(false); }
          }}>{busy ? 'Starting…' : `Upload ${chosen.length} Short${chosen.length === 1 ? '' : 's'}`}</button>
          <span className="muted" style={{fontSize: 12}}>Uses {chosen.length} of YouTube's 100 uploads a day</span>
        </div>
      </>) : null}
    </div>
  );
}

const toLocal = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? '' : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

const LANE_KEY = 'studio.laneWidth', LANE_DEFAULT = 420, LANE_MIN = 300, LANE_MAX = 760;
const RAIL_KEY = 'studio.railWidth', RAIL_DEFAULT = 250, RAIL_MIN = 200, RAIL_MAX = 420;
const clampRail = (w: number) => Math.min(RAIL_MAX, Math.max(RAIL_MIN, Math.round(w)));
/** Desktop layout (three columns) from 901 px; below it the steps are a strip and the details a sheet. */
function useWide() {
  const q = '(min-width: 901px)';
  const [wide, setWide] = useState(() => typeof matchMedia === 'function' && matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q); const f = () => setWide(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return wide;
}
/** A column edge you drag (or move with the arrow keys; double-click resets). dir 1: the column is left of the edge. */
function Grip({label, value, min, max, reset, set, dir, className}: {label: string; value: number; min: number; max: number; reset: number; set: (w: number) => void; dir: 1 | -1; className: string}) {
  return (
    <div className={className} role="separator" aria-orientation="vertical" aria-label={label} tabIndex={0} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); set(value - 24 * dir); } if (e.key === 'ArrowRight') { e.preventDefault(); set(value + 24 * dir); } }}
      onDoubleClick={() => set(reset)}
      onPointerDown={(e) => {
        const x0 = e.clientX, w0 = value, el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        const move = (m: PointerEvent) => set(w0 + (m.clientX - x0) * dir);
        const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); };
        el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
      }} />
  );
}
const clampLane = (w: number) => Math.round(Math.min(LANE_MAX, Math.max(LANE_MIN, w)));

const STATUS: Record<ToolJob['status'], string> = {queued: 'Queued', running: 'Running', done: 'Done', failed: 'Failed', stopped: 'Stopped'};

/** One job: its name, state, the end of its log, Stop or Retry. */
function JobBox({j, channel, act}: {j: ToolJob; channel: string; act: (f: () => Promise<unknown>) => Promise<void>}) {
  return (
    <div className={`job${j.status === 'failed' ? ' failed' : ''}`}>
      <div className="h"><b>{j.label}</b><span className="s"><span className={`dot${j.status === 'running' ? ' live' : j.status === 'failed' ? ' red' : ''}`} /><span className="mono sm">{STATUS[j.status]}</span></span></div>
      {j.log.length ? <pre>{logTail(j)}</pre> : null}
      {j.status === 'running' ? <button className="btn sm" onClick={() => void act(() => api.stopJob(j.id))}>Stop</button> : null}
      {j.retry ? <button className="btn sm" onClick={() => void act(() => api.retryJob(channel, j.id))}>Retry</button> : null}
    </div>
  );
}

/** What a step can do besides its picks: Build renders, Voice remakes, Review watches and checks, Publish and Shorts. */
function StepTools({v, channel, slug, step, act, comment, openPanel, onVoice, file}: {v: VideoView; channel: string; slug: string; step: string;
  act: (f: () => Promise<unknown>) => Promise<void>; comment: (t: string) => void; openPanel: (p: PanelRef) => void; onVoice: () => Promise<void>; file: (p: string) => string}) {
  const player = useRef<HTMLVideoElement>(null);
  const [yt, setYt] = useState(false);
  const movie = v.files.video ?? v.files.draft;
  const panel = (id: string) => v.panels?.find((p) => p.id === id);
  if (step === 'build') return (
    <div className="job"><div className="h"><b>Render</b></div>
      <span className="muted" style={{fontSize: 13}}>A quick preview is free and takes about a minute: good for checking timing. The full render is the final video. Both draw only the shots that changed since the last one.</span>
      <div className="row">
        <button className="btn sm" disabled={v.busy} onClick={() => void act(() => api.tool(channel, slug, 'draft'))}>Quick preview</button>
        <button className="btn sm" disabled={v.busy} onClick={() => void act(() => api.tool(channel, slug, 'build'))}>Full render</button>
        {v.files.sheet ? <a className="btn sm ghost" href={file(v.files.sheet)} target="_blank" rel="noreferrer">Contact sheet</a> : null}
      </div>
    </div>);
  if (step === 'shots' && v.steps.find((x) => x.id === 'shots')?.state === 'done') return <ShotStylePicks channel={channel} slug={slug} updated={v.updated} busy={v.busy} onSaved={() => void act(async () => {})} />;
  if (step === 'voice' && v.voice) return (
    <div className={`job${v.steps.find((x) => x.id === 'voice')?.stale ? ' failed' : ''}`}><div className="h"><b>Voice: {v.voice.name}</b></div>
      {v.steps.find((x) => x.id === 'voice')?.stale ? <span className="muted" style={{fontSize: 13}}>The script changed after the voice was made.</span> : null}
      <div className="row">{v.voice.id === 'mac-draft'
        ? <button className="btn sm" onClick={() => void onVoice()}>Make the draft voice again (free)</button>
        : <button className="btn sm" onClick={() => { if (confirm(`Make the full voice again with "${v.voice!.name}"? This uses your ElevenLabs credits.`)) void onVoice(); }}>Make the voice again (paid)</button>}</div>
    </div>);
  if (step === 'review') return (<>
    {movie ? (
      <div className="job player"><div className="h"><b>{v.files.video ? 'The video' : 'Draft'}</b></div>
        <video ref={player} src={file(movie)} controls preload="metadata" playsInline>{v.files.captions ? <track kind="captions" src={file(v.files.captions)} default /> : null}</video>
        <div className="bar"><button className="btn sm" onClick={() => { const t = player.current?.currentTime ?? 0; player.current?.pause(); comment([clock(t), shotAt(v.shotStarts, t)].filter(Boolean).join(', ')); }}>Comment at this moment</button></div>
      </div>) : null}
    {panel('qa') ? <button className="btn sm" style={{alignSelf: 'flex-start'}} onClick={() => openPanel(panel('qa')!)}>Open the automatic checks (QA)</button> : null}
  </>);
  if (step === 'publish') return v.youtube ? (<>
    <YouTubeCard key={v.youtube.videoId} channel={channel} slug={slug} onOpen={() => setYt(true)} />
    {yt ? <YouTubeSheet channel={channel} slug={slug} onClose={() => setYt(false)} /> : null}
  </>) : null;
  if (step === 'shorts' && v.shorts.length) return (
    <div className="job"><div className="h"><b>Shorts</b><button className="btn sm" disabled={v.busy} onClick={() => void act(() => api.tool(channel, slug, 'shorts'))}>Cut Shorts</button></div>
      {v.shorts.map((s) => <ShortRow key={s.id} s={s} blocked={v.uploadBlocked} href={s.file ? file(s.file) : ''}
        onUpload={async (schedule) => { let ok = true; await act(() => api.tool(channel, slug, 'short-upload', {short: s.id, ...(schedule ? {schedule} : {})}).catch((e) => { ok = false; throw e; })); return ok; }} />)}
    </div>);
  return null;
}

/** The video's header actions: Watch, Running (Claude and every job, with logs), and ⋯ (template, done, costs, folder, drop). */
function VideoActions({v, channel, slug, act, comment, zoom, openPanel, openStep}: {v: VideoView; channel: string; slug: string; act: (f: () => Promise<unknown>) => Promise<void>;
  comment: (t: string) => void; zoom: (u: string) => void; openPanel: (p: PanelRef) => void; openStep: (s: string) => void}) {
  const [open, setOpen] = useState<null | 'run' | 'menu' | 'watch'>(null);
  const player = useRef<HTMLVideoElement>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setSlot(document.getElementById('top-actions')); }, []);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [open]);
  const f = (p: string) => api.file(channel, p, v.updated);
  const movie = v.files.video ?? v.files.draft;
  const thinking = [...v.chat.messages].reverse().find((m) => m.role === 'claude' && m.status === 'thinking');
  const live = v.jobs.filter((j) => j.status === 'running' || j.status === 'queued');
  const failed = v.jobs.filter((j) => j.status === 'failed' && j.retry);
  const costs = v.panels?.find((p) => p.id === 'ledger' || /cost/i.test(p.title));
  const who = leadName(v.chat.lead);
  const runLabel = live.length ? `${live[0].label}${live.length > 1 ? ` +${live.length - 1}` : ''}` : thinking ? who : failed.length ? `${failed.length} failed` : 'Activity';
  if (!slot) return null;
  return createPortal(<>
    {movie ? <button className={`pill-btn watch-btn${open === 'watch' ? ' on' : ''}`} onClick={() => setOpen(open === 'watch' ? null : 'watch')} aria-label="Watch the video"><Icon name="play" size={12} /><span className="lbl">Watch</span></button> : null}
    <button className={`pill-btn${live.length || thinking ? ' busy' : failed.length ? ' bad' : ''}${open === 'run' ? ' on' : ''}`} onClick={() => setOpen(open === 'run' ? null : 'run')} aria-expanded={open === 'run'} aria-label={`Running and recent: ${runLabel}`}>
      {live.length || thinking ? <span className="dot live" /> : failed.length ? <span className="dot red" /> : null}<span className="lbl">{runLabel}</span></button>
    <button className={`round sm${open === 'menu' ? ' on' : ''}`} onClick={() => setOpen(open === 'menu' ? null : 'menu')} aria-expanded={open === 'menu'} aria-haspopup="menu" aria-label="More for this video"><Icon name="more" size={16} /></button>
    {open ? <div className="pop-scrim" onClick={() => setOpen(null)} aria-hidden="true" /> : null}
    {open === 'run' ? (
      <div className="pop run-pop" role="dialog" aria-label="Running and recent">
        <span className="mono">Running and recent</span>
        {thinking ? <div className="job"><div className="h"><b>{who}</b><span className="s"><span className="dot live" /><span className="mono sm">Working</span></span></div><span className="muted" style={{fontSize: 12}}>{thinking.progress ?? 'Thinking…'}</span></div> : null}
        {v.jobs.slice(0, 6).map((j) => <JobBox key={j.id} j={j} channel={channel} act={act} />)}
        {!thinking && !v.jobs.length ? <span className="muted" style={{fontSize: 13}}>Nothing running. Paid steps and uploads only run when you click.</span> : null}
      </div>) : null}
    {open === 'menu' ? (
      <div className="pop menu-pop" role="menu">
        <a role="menuitem" href={href({page: 'templates', template: '_from', channel, slug})} onClick={() => setOpen(null)}>Make a template from this video</a>
        {v.youtube?.videoId ? null : <button role="menuitem" onClick={() => { setOpen(null); void act(() => api.markDone(channel, slug, !v.markedDone)); }}>{v.markedDone ? 'Mark not done' : 'Mark done'}</button>}
        {costs ? <button role="menuitem" onClick={() => { setOpen(null); openPanel(costs); }}>What this video cost</button> : null}
        <a role="menuitem" href={api.file(channel, `${v.files.folder}/brief.md`)} target="_blank" rel="noreferrer" onClick={() => setOpen(null)}>Open the brief</a>
        {v.dropped || v.youtube?.videoId || v.markedDone ? null : <>
          <hr />
          <button role="menuitem" className="danger" disabled={v.busy || v.jobs.some((j) => j.status === 'running' || j.status === 'queued')}
            onClick={() => { setOpen(null); const r = prompt('Drop this idea? It leaves Home and the library (files stay; the Dropped list can restore it).\n\nWhy, in a few words (optional, helps topic ideas skip it):'); if (r === null) return; void act(async () => { await api.drop(channel, slug, true, r.trim() || undefined); go({channel}); }); }}>Drop idea…</button>
        </>}
      </div>) : null}
    {open === 'watch' && movie ? createPortal(
      <div className="board-wrap" role="dialog" aria-modal="true" aria-label="Watch the video" onClick={(e) => { if (e.target === e.currentTarget) setOpen(null); }}>
        <div className="watch-box">
          <div className="row" style={{justifyContent: 'space-between'}}><span className="mono">{v.files.video ? 'The video' : 'Draft'}</span><button className="btn sm ghost" onClick={() => setOpen(null)} aria-label="Close">✕</button></div>
          <video ref={player} src={f(movie)} controls autoPlay preload="metadata" playsInline>{v.files.captions ? <track kind="captions" src={f(v.files.captions)} default /> : null}</video>
          <div className="row">
            <button className="btn sm" onClick={() => { const t = player.current?.currentTime ?? 0; player.current?.pause(); setOpen(null); comment([clock(t), shotAt(v.shotStarts, t)].filter(Boolean).join(', ')); }}>Comment at this moment</button>
            {v.files.sheet ? <button className="btn sm ghost" onClick={() => { setOpen(null); zoom(f(v.files.sheet!)); }}>Contact sheet</button> : null}
            <button className="btn sm ghost" onClick={() => { setOpen(null); openStep('build'); }}>Render again…</button>
          </div>
        </div>
      </div>, document.body) : null}
  </>, slot);
}

/** A picture full size: Escape, a click or the Close button shuts it, and focus goes back where it was. */
// The picture the owner clicked last: the viewer pages through the pictures next to it (the same card set, shown
// pictures or step panel), or through all pictures in that column when it stands alone.
let lastPic: Element | null = null;
if (typeof document !== 'undefined') document.addEventListener('click', (e) => { const b = (e.target as Element | null)?.closest?.('.pic'); if (b) lastPic = b; }, true);
const picsNear = (src: string) => {
  const list = (root: Element | null | undefined) => [...(root?.querySelectorAll('.pic') ?? [])]
    .map((b) => ({src: b.querySelector('img')?.getAttribute('src') ?? '', label: (b.getAttribute('aria-label') ?? '').replace(/^Open (picture|the [^ ]+ picture|)\s*:?\s*/, '')}))
    .filter((x) => x.src);
  let pics = list(lastPic?.closest('.show, .cards, .thumbs'));
  if (pics.length < 2) pics = list(lastPic?.closest('.work, .lane'));
  return pics.some((x) => x.src === src) ? pics : [{src, label: ''}];
};

function Lightbox({src, onClose}: {src: string; onClose: () => void}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [pics] = useState(() => picsNear(src));
  const [i, setI] = useState(() => Math.max(0, pics.findIndex((x) => x.src === src)));
  const n = pics.length;
  const go = useCallback((d: number) => setI((k) => (k + d + n) % n), [n]);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && n > 1) { e.preventDefault(); go(1); }
      else if (e.key === 'ArrowLeft' && n > 1) { e.preventDefault(); go(-1); }
    };
    addEventListener('keydown', k);
    return () => { removeEventListener('keydown', k); back?.focus(); };
  }, [onClose, go, n]);
  const stop = (f: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); f(); };
  return (
    <div className="lightbox" onClick={onClose} role="dialog" aria-modal="true" aria-label="Picture">
      <img src={pics[i].src} alt={pics[i].label} />
      <button ref={ref} className="btn sm lb-close" onClick={onClose}>Close</button>
      {n > 1 ? (<>
        <button className="btn lb-nav lb-prev" aria-label="Previous picture" onClick={stop(() => go(-1))}>‹</button>
        <button className="btn lb-nav lb-next" aria-label="Next picture" onClick={stop(() => go(1))}>›</button>
        <div className="lb-count mono" aria-live="polite">{i + 1} / {n}{pics[i].label ? ` · ${pics[i].label}` : ''}</div>
      </>) : null}
    </div>
  );
}

/** A step, opened from the progress rail: what it holds now, earlier versions, and Redo (which says what it touches first). */
/** A job's last lines; a failed one also shows its first error line and the two after it (the cause sits above the tail). */
function logTail(j: ToolJob) {
  // eslint-disable-next-line no-control-regex
  const log = j.log.map((l) => l.replace(/\x1b\[[0-9;]*m/g, ''));
  const last = log.slice(-4);
  if (j.status !== 'failed') return last.join('\n');
  const i = log.findIndex((l) => /\b(Error|error|ERROR)\b[:!]|Traceback|✗/.test(l));
  const first = i >= 0 && i < log.length - 4 ? log.slice(i, Math.min(i + 3, log.length - 4)) : [];
  return [...first, ...(first.length ? ['…'] : []), ...last].join('\n');
}

function StepPanel({v, channel, slug, step, file, zoom, onClose, onKeep, onRedo, onVoice, onBoard, act, comment, openPanel}: {v: VideoView; channel: string; slug: string; step: string; file: (p: string) => string;
  zoom: (u: string) => void; onClose: () => void; onKeep: () => Promise<void>; onRedo: () => Promise<void>; onVoice: () => Promise<void>; onBoard: () => void;
  act: (f: () => Promise<unknown>) => Promise<void>; comment: (t: string) => void; openPanel: (p: PanelRef) => void}) {
  const [d, setD] = useState<StepDetail | null>(null);
  const [ask, setAsk] = useState(false);
  const [compare, setCompare] = useState(false);
  useEffect(() => { if (!compare) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setCompare(false); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [compare]);
  const s = v.steps.find((x) => x.id === step);
  useEffect(() => { api.stepDetail(channel, slug, step).then(setD, () => setD(null)); }, [channel, slug, step, v.updated]);
  if (!s) return null;
  const openAt = v.steps.findIndex((x) => x.state !== 'done' || x.stale), at = v.steps.indexOf(s);
  const state = s.running ? 'Running' : s.stale ? 'Out of date' : s.state === 'done' && openAt >= 0 && at > openAt ? `Redo after ${v.steps[openAt].name}` : s.state === 'done' ? 'Done' : s.state === 'now' ? 'Doing now' : 'Later';
  return (
    <aside className="lane steppanel" aria-label={`Step: ${s.name}`}>
      <div className="row" style={{justifyContent: 'space-between'}}><span className="mono">Step · {state}</span>
        <button className="btn sm ghost" onClick={onClose} aria-label="Close the step">✕</button></div>
      <h2>{s.name}</h2>
      {s.running ? <div className="job running-now"><span className="dot live" /> <b>{s.running}</b><span className="mono sm">Running now: this step updates when it finishes</span></div> : null}
      {s.state === 'now' || s.running ? v.jobs.filter((j) => j.status === 'running' || j.status === 'queued').map((j) => <JobBox key={j.id} j={j} channel={channel} act={act} />) : null}
      <StepTools v={v} channel={channel} slug={slug} step={step} act={act} comment={comment} openPanel={openPanel} onVoice={onVoice} file={file} />
      {!d ? <span className="muted">Loading…</span> : (<>
        <div className="job"><span className="mono sm">Where it stands</span>
          {s.check ? <><span style={{fontSize: 13, lineHeight: 1.5}}>{s.check}. It may still be fine. If not, redo this step below.</span>
            <div className="row"><button className="btn" onClick={() => void onKeep()}>Still fine, keep it</button></div></> : null}
          {d.picked ? <div className="picked"><span className="mono sm">Picked</span><b>{d.picked}</b></div> : null}
          {d.text ? <div className="md"><Markdown text={d.text} /></div> : null}
          {d.audio ? <audio src={file(d.audio)} controls preload="metadata" /> : null}
          {d.image ? <button className="pic" aria-label={`Open the ${s.name.toLowerCase()} picture`} onClick={() => zoom(file(d.image!))}><img src={file(d.image)} alt="" /></button> : null}
          {d.video ? <video src={file(d.video)} controls preload="metadata" playsInline /> : null}
          {d.videos?.map((p) => <video key={p} src={file(p)} controls preload="metadata" playsInline />)}
          {d.rounds?.length ? <button className="btn inv" onClick={() => setCompare(true)}>Compare the loops side by side</button> : null}
          {compare && d.rounds ? createPortal(
            // On the page itself: inside the step panel (a .job box in its own stacking context) it took the panel's styles
            // and sat under the composer.
            <div className="board-wrap" role="dialog" aria-modal="true" aria-label="Compare the audit loops">
              <div className="board">
                <header className="board-head"><h2>Audit loops</h2><button className="btn sm ghost" onClick={() => setCompare(false)} aria-label="Close">✕</button></header>
                <div className="loop-cols">
                  {d.rounds.map((r) => (
                    <section key={r.round} className="loop-col">
                      <div className="row" style={{justifyContent: 'space-between'}}><b>{r.round === 1 ? 'Before (round 1)' : r.last ? `Final (round ${r.round})` : `After loop ${r.round - 1}`}</b>
                        <span className="mono">{r.overall !== undefined ? `${r.overall.toFixed(1)} / 10` : '–'}</span></div>
                      {r.video ? <video src={file(r.video)} controls preload="metadata" playsInline /> : <span className="muted sm">Video not kept</span>}
                      <span className="mono sm">{r.last ? 'Scored only' : 'The lead changed after this round'}</span>
                      {r.fixes ? <div className="md"><Markdown text={r.fixes} /></div> : <span className="muted sm">{r.last ? '' : 'No notes yet'}</span>}
                    </section>
                  ))}
                </div>
              </div>
            </div>, document.body) : null}
          {step === 'images' ? <button className="btn inv" onClick={onBoard}>Review the images, shot by shot</button> : null}
          {d.images?.length ? <div className="thumbs">{d.images.map((p) => <button key={p} className="pic" aria-label={`Open ${p}`} onClick={() => zoom(file(p))}><img src={file(p)} alt="" loading="lazy" /></button>)}</div> : null}
        </div>
        <details className="step-more"><summary>History and links{d.versions.length ? <span className="muted"> {d.versions.length} earlier version{d.versions.length === 1 ? '' : 's'}</span> : null}</summary>
          {d.versions.length ? <ul className="versions">{d.versions.slice().reverse().map((x, k) => <li key={k}><s>{x.title}</s><span>{new Date(x.at).toLocaleString()}</span></li>)}</ul> : <span className="muted">No earlier versions</span>}
          <span><span className="muted">Made from </span>{d.from.length ? d.from.join(', ') : 'your brief'}</span>
          <span><span className="muted">Used by </span>{d.feeds.length ? d.feeds.join(', ') : 'nothing after it'}</span></details>
        {s.state !== 'later' || s.stale ? (ask ? (
          <div className="job failed">
            <b>Redo {s.name}?</b>
            <span style={{fontSize: 13, lineHeight: 1.5}}>{d.redoes.length ? `The lead goes back to ${s.name} and comes forward again. These are redone after it, in order: ${d.redoes.join(', ')}. Paid steps still wait for your click.` : 'The lead redoes only this step. Nothing after it changes.'}</span>
            <div className="row"><button className="btn red" disabled={v.busy} onClick={() => void onRedo()}>Go back to {s.name}</button><button className="btn" onClick={() => setAsk(false)}>Cancel</button></div>
            {v.busy ? <span className="muted" style={{fontSize: 12}}>The lead is answering: redo when it has finished.</span> : null}
          </div>
        ) : <button className="btn" onClick={() => setAsk(true)}>Redo this step</button>) : null}
      </>)}
    </aside>
  );
}
