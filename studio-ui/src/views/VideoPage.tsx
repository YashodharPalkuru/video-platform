/**
 * One video (13 Dec workflow redesign): the five stages on the left, the open step (or Autopilot's results) in the
 * middle, Activity on the right. No tab row: each tool sits in the step it belongs to; Watch is in the header;
 * comments, files and Start over are in ⋯.
 */
import {useCallback, useEffect, useMemo, useState} from 'react';
import {Alert, Button, Checkbox, Dialog, Icon, Popover, SegmentedControl, Sheet, Skeleton, Text, useToast} from '../ui';

import type {ChannelInfo, Comment, StageId, VideoState} from '../../../src/studio/api-types';
import {api} from '../api';
import {go, Route} from '../route';
import {langName, useMedia} from '../format';
import {StatusIcon} from '../status';
import {ActivityPane, ClaudeChat, paneTarget} from './ClaudePane';
import {pickStep, StepsView} from './StepsView';
import {WatchView} from './WatchView';
import {CommentsView} from './CommentsView';
import {ExtensionPanel} from './ExtensionPanel';
import {AutopilotBar, STAGES, StageNav, stageItems, stageLook, useStartOver} from './Stages';
import {ReportButton} from '../parts/Lead';

export type VideoCtx = {
  channel: string; slug: string; video: VideoState; lang: string;
  refresh: () => Promise<void>; setVideo: (v: VideoState) => void;
  /** Merge one changed comment into the local state. */
  upsertComment: (c: Comment) => void;
  open: (tab: string, item?: string) => void;
  /** Show another language (Produce and Publish). */
  setLang: (lang: string) => void;
};

export function VideoPage({channel, slug, route, onChanged}: {channel: ChannelInfo; slug: string; route: Route; onChanged: () => void}) {
  const [video, setVideo] = useState<VideoState | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const langKey = `vp-studio-lang:${channel.id}/${slug}`;
  const [lang, setLangState] = useState<string | null>(() => { try { return localStorage.getItem(langKey); } catch { return null; } });
  const setLang = (l: string) => { setLangState(l); try { localStorage.setItem(langKey, l); } catch { /* private mode */ } };
  /** The Activity pane sits beside the page from 1280 px (remembered per browser); narrower, it opens as a sheet. Claude is a chat (bottom right). */
  const wide = useMedia('(min-width: 1280px)');
  /** The four stages sit in a left column from 1012 px; narrower, the stage bar on the Steps tab is enough. */
  const roomy = useMedia('(min-width: 1012px)');
  const [paneOpen, setPaneOpenState] = useState(() => { try { return localStorage.getItem('vp-studio-pane') !== 'closed'; } catch { return true; } });
  const setPaneOpen = (v: boolean) => { setPaneOpenState(v); try { localStorage.setItem('vp-studio-pane', v ? 'open' : 'closed'); } catch { /* private mode */ } };
  const [sheet, setSheet] = useState(false);
  const refresh = useCallback(async () => {
    try { const v = await api.video(channel.id, slug); setVideo(v); setErr(null); } catch (e) { setErr((e as Error).message); }
  }, [channel.id, slug]);
  useEffect(() => { refresh(); }, [refresh]);
  // Live while something runs; otherwise re-read when the window regains focus (files may have changed in an editor).
  // Autopilot counts as live too: the page follows it step by step without a reload.
  const running = video?.runs.some((r) => r.status === 'running' || r.status === 'queued') || video?.autopilot?.status === 'running' || video?.chat?.messages.some((m) => m.status === 'thinking');
  useEffect(() => { if (!running) return; const t = setInterval(refresh, 2500); return () => clearInterval(t); }, [running, refresh]);
  useEffect(() => { const on = () => refresh(); addEventListener('focus', on); return () => removeEventListener('focus', on); }, [refresh]);

  const ctx = useMemo<VideoCtx | null>(() => video && {
    channel: channel.id, slug, video, lang: lang && video.langs.includes(lang) ? lang : video.base,
    refresh: async () => { await refresh(); onChanged(); }, setVideo: (v) => { setVideo(v); onChanged(); },
    upsertComment: (c) => setVideo((v) => v && {...v, comments: v.comments.some((x) => x.id === c.id) ? v.comments.map((x) => (x.id === c.id ? c : x)) : [...v.comments, c]}),
    open: (tab, item) => go({channel: channel.id, slug, tab, item}),
    setLang,
  }, [video, lang, channel.id, slug, refresh, onChanged]);

  if (err) return <Alert variant="error" title={`Could not load ${slug}`}>{err}</Alert>;
  if (!video || !ctx) return <div className="st-page"><Skeleton width="40%" height={32} /><Skeleton height={240} /></div>;

  // Old links still land: #/ch/slug/scenes/S01 (Visuals ▸ Scenes), /claims (Fact check ▸ Claims), /x-<ext>-<panel> or
  // /tools/<panel> (the step or stage the tool belongs to), /steps/stage:<id> (that stage's first open step).
  const panelKey = route.tab?.startsWith('x-') ? route.tab : route.tab === 'tools' ? route.item : undefined;
  const placed = panelKey ? video.panels.find((p) => `x-${p.ext}-${p.id}` === panelKey) : undefined;
  let item = route.tab === 'steps' || !route.tab ? route.item : undefined;
  let sub = route.sub;
  let scene: string | undefined;
  if (route.tab === 'scenes') { item = 'visuals'; sub = 'scenes'; scene = route.item; }
  if (route.tab === 'claims') { item = 'claims'; sub = 'claims'; }
  if (placed && placed.at && video.steps.some((s) => s.id === placed.at)) { item = placed.at; sub = panelKey; }
  else if (placed && placed.at && placed.at !== 'activity') item = panelKey;
  if (item?.startsWith('stage:')) {
    const st = item.slice(6);
    const steps = video.steps.filter((s) => s.stage === st && s.status !== 'skip');
    item = (steps.find((s) => s.status === 'review' || s.status === 'stale' || s.status === 'changes') ?? steps.find((s) => s.status !== 'approved') ?? steps[0])?.id
      ?? (() => { const p = video.panels.find((x) => x.at === st); return p && `x-${p.ext}-${p.id}`; })();
  }
  const loose = placed && (!placed.at || placed.at === 'activity') ? placed : undefined;
  const view = route.tab === 'watch' ? 'watch' : route.tab === 'comments' ? 'comments' : loose ? 'panel' : 'steps';
  const openItem = item?.startsWith('x-') ? item : undefined;
  const current = openItem ? video.panels.find((p) => `x-${p.ext}-${p.id}` === openItem)?.at as StageId | undefined ?? 'publish' : pickStep(video, item).stage;
  const about = paneTarget(ctx, view === 'steps' ? (scene ? 'scenes' : 'steps') : view, scene ?? item);
  const live = video.runs.filter((r) => r.status === 'running' || r.status === 'queued').length;
  const pane = <ActivityPane ctx={ctx} onClose={wide ? () => setPaneOpen(false) : undefined} />;
  // Watch only a draft made from the current inputs: an older one stays reachable from Render, marked old.
  const hasDraft = video.steps.some((s) => s.id === 'render' && s.outputs.some((o) => o.kind === 'video' && o.lang === ctx.lang)) && !video.staleDraft?.[ctx.lang];
  const back = `#/${encodeURIComponent(channel.id)}`;
  const backToSteps = <Button size="sm" variant="ghost" icon="arrow-left" onClick={() => go({channel: channel.id, slug})}>Back to the steps</Button>;
  return (
    <div className={`st-video${wide && paneOpen ? ' has-pane' : ''}${roomy ? ' has-stages' : ''}${(view === 'steps' && scene) || view === 'watch' ? ' is-focus' : ''}`}>
      {roomy && (
        <aside className="st-stages-col">
          <StageNav ctx={ctx} current={current} item={openItem ?? (view === 'steps' ? pickStep(video, item).id : undefined)} back={back} />
        </aside>
      )}
      <div className="st-page">
        <header className="st-head">
          <div className="st-head-title">
            <Text as="h1" variant="headline-m">{video.title}</Text>
          </div>
          <div className="st-row st-wrap">
            {current === 'publish' && video.langs.length > 1 && (
              <SegmentedControl label="Language" value={ctx.lang} onChange={setLang} options={video.langs.map((l) => ({value: l, label: langName(l)}))} />
            )}
            {hasDraft && view !== 'watch' && <Button icon="play" onClick={() => go({channel: channel.id, slug, tab: 'watch'})}>{video.steps.find((s) => s.id === 'check')?.status === 'approved' ? 'Watch final' : 'Watch draft'}</Button>}
            {(!wide || !paneOpen) && <Button icon="refresh-cw" count={live || undefined} onClick={() => (wide ? setPaneOpen(true) : setSheet(true))} aria-expanded={wide ? paneOpen : sheet}>Activity</Button>}
            <MoreMenu ctx={ctx} languages={channel.languages ?? []} base={channel.baseLanguage ?? video.base} />
          </div>
        </header>
        {!roomy && <StagePills ctx={ctx} current={current} />}
        {view === 'watch' ? <>{backToSteps}<WatchView ctx={ctx} /></>
          : view === 'comments' ? <>{backToSteps}<CommentsView ctx={ctx} /></>
          : view === 'panel' ? <>{backToSteps}<ExtensionPanel channel={channel.id} slug={slug} panel={loose!} refreshKey={video.runs.length} onRun={refresh} /></>
          : <>
            <AutopilotBar ctx={ctx} onSteps />
            <StepsView ctx={ctx} item={item} sub={sub} scene={scene} />
          </>}
      </div>
      {wide && paneOpen && <aside className="st-pane-col" aria-label="Activity">{pane}</aside>}
      {!wide && <Sheet open={sheet} onClose={() => setSheet(false)} title="Activity" side="right">{pane}</Sheet>}
      <ClaudeChat ctx={ctx} about={about} />
    </div>
  );
}

/** ⋯ on a video: things you need now and then. Start over, comments, files and any tool not placed on a step. */
function MoreMenu({ctx, languages, base}: {ctx: VideoCtx; languages: string[]; base: string}) {
  const {video} = ctx;
  const [langOpen, setLangOpen] = useState(false);
  const startOver = useStartOver(ctx);
  const loose = video.panels.filter((p) => !p.at);
  const open = video.comments.filter((c) => c.status !== 'resolved').length;
  return (
    <>
    <Popover className="st-more" align="end" label="More for this video" trigger={<span className="st-more-trigger"><Icon name="kebab" /><span className="st-sr">More: start over, comments, files, report an issue</span></span>}>
      <div className="st-menu">
        <div className="st-menu-group">
          <button className="st-menu-item" onClick={() => ctx.open('comments')}><Icon name="message-circle" size="sm" /><span className="st-grow">All comments</span>{open > 0 && <span className="st-profile-handle">{open} open</span>}</button>
          {loose.map((p) => <button key={`${p.ext}-${p.id}`} className="st-menu-item" onClick={() => ctx.open(`x-${p.ext}-${p.id}`)}><Icon name="file" size="sm" />{p.title}</button>)}
          <Text variant="caption" tone="secondary" className="st-mono st-menu-note">{video.dir}</Text>
        </div>
        <div className="st-menu-group">
          {languages.length > 1 && <button className="st-menu-item" onClick={() => setLangOpen(true)}><Icon name="settings" size="sm" />Languages…</button>}
          <ReportButton ctx={ctx} variant="ghost" />
          {(video.autopilot || video.progress.done > 0) && <button className="st-menu-item" onClick={startOver}><Icon name="refresh-cw" size="sm" />Start over from Topic…</button>}
        </div>
      </div>
    </Popover>
    {languages.length > 1 && <LanguagesDialog ctx={ctx} languages={languages} base={base} open={langOpen} onClose={() => setLangOpen(false)} />}
    </>
  );
}

/** Which languages this video is made in. Continue Autopilot after adding one: it makes what is missing (Localize, Voice, Stills). */
function LanguagesDialog({ctx, languages, base, open, onClose}: {ctx: VideoCtx; languages: string[]; base: string; open: boolean; onClose: () => void}) {
  const [picked, setPicked] = useState<string[]>(() => ctx.video.langs.filter((l) => l !== base));
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const others = languages.filter((l) => l !== base);
  const save = async () => {
    setBusy(true);
    try { const r = await api.setLanguages(ctx.channel, ctx.slug, [base, ...picked]); ctx.setVideo(r.video); onClose(); toast('Languages saved', {variant: 'success'}); }
    catch (e) { toast((e as Error).message, {variant: 'error'}); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Languages of this video"
      actions={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save</Button></>}>
      <div className="st-stack" role="group" aria-label="Languages">
        <Checkbox label={`${langName(base)} (the original)`} checked onCheckedChange={() => undefined} />
        {others.map((l) => <Checkbox key={l} label={`Also ${langName(l)}`} checked={picked.includes(l)} onCheckedChange={(x) => setPicked(x ? [...picked, l] : picked.filter((y) => y !== l))} />)}
        <Text variant="body-s" tone="secondary">After adding a language press Continue Autopilot: it translates and voices it, which uses Claude. Taking one away stops work on it; files already made stay.</Text>
      </div>
    </Dialog>
  );
}

/** Phones and narrow windows: the five stages as one row of pills (the left list does not fit). */
function StagePills({ctx, current}: {ctx: VideoCtx; current: StageId}) {
  const {video} = ctx;
  return (
    <nav className="st-stagepills" aria-label="Stages">
      {STAGES.map((st) => {
        const look = stageLook(video, st.id);
        const items = stageItems(video, st.id);
        const first = items.find((x) => x.look === 'review') ?? items.find((x) => x.look !== 'approved') ?? items[0];
        return (
          <button key={st.id} className={`st-stagepill is-${look}${st.id === current ? ' is-current' : ''}`} aria-current={st.id === current ? 'step' : undefined}
            onClick={() => first && ctx.open('steps', first.key)}>
            <StatusIcon value={look === 'skip' ? 'skip' : look} />{st.name}
          </button>
        );
      })}
    </nav>
  );
}
