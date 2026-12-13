/** One video: header with progress, Needs you, tabs (steps, scenes, watch, claims, comments, tools), and the Claude pane. */
import {useCallback, useEffect, useMemo, useState} from 'react';
import {Alert, Button, Checkbox, Dialog, Icon, SegmentedControl, Sheet, Skeleton, Tabs, Text, useToast} from '../ui';
import type {ChannelInfo, Comment, VideoState} from '../../../src/studio/api-types';
import {api} from '../api';
import {go, Route} from '../route';
import {langName, useMedia} from '../format';
import {ProgressDots} from '../status';
import {ActivityPane, ClaudeChat, paneTarget} from './ClaudePane';
import {pickStep, StepsView} from './StepsView';
import {ScenesView} from './ScenesView';
import {WatchView} from './WatchView';
import {ClaimsView} from './ClaimsView';
import {CommentsView} from './CommentsView';
import {ExtensionPanel} from './ExtensionPanel';
import {AutopilotBar, StageNav} from './Stages';

export type VideoCtx = {
  channel: string; slug: string; video: VideoState; lang: string;
  refresh: () => Promise<void>; setVideo: (v: VideoState) => void;
  /** Merge one changed comment into the local state. */
  upsertComment: (c: Comment) => void;
  open: (tab: string, item?: string) => void;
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
  }, [video, lang, channel.id, slug, refresh, onChanged]);

  if (err) return <Alert variant="error" title={`Could not load ${slug}`}>{err}</Alert>;
  if (!video || !ctx) return <div className="st-page"><Skeleton width="40%" height={32} /><Skeleton height={240} /></div>;

  // Review tabs come first; every tool panel (QA, Shorts, YouTube, queue, costs, files...) sits under one Tools tab.
  // Old links (#/ch/slug/x-<ext>-<panel>) still open the right tool.
  const tools = video.panels.map((p) => ({id: `x-${p.ext}-${p.id}`, label: p.title, content: <ExtensionPanel channel={channel.id} slug={slug} panel={p} refreshKey={video.runs.length} onRun={refresh} />}));
  const asTool = route.tab?.startsWith('x-') ? route.tab : route.tab === 'tools' ? route.item : undefined;
  const tool = tools.find((t) => t.id === asTool)?.id ?? tools[0]?.id;
  const tab = asTool ? 'tools' : route.tab ?? 'steps';
  const open = video.comments.filter((c) => c.status !== 'resolved').length;
  const tabs = [
    {id: 'steps', label: 'Steps', content: <StepsView ctx={ctx} item={route.item} />},
    {id: 'scenes', label: `Scenes${video.scenes.length ? ` · ${video.scenes.length}` : ''}`, content: <ScenesView ctx={ctx} item={route.item} />, disabled: !video.hasStoryboard},
    {id: 'watch', label: 'Watch', content: <WatchView ctx={ctx} />},
    {id: 'claims', label: `Claims${video.claims ? ` · ${video.claims.length}` : ''}`, content: <ClaimsView ctx={ctx} />, disabled: !video.claims},
    {id: 'comments', label: `Comments${open ? ` · ${open}` : ''}`, content: <CommentsView ctx={ctx} />},
    ...(tools.length ? [{id: 'tools', label: `Tools · ${tools.length}`, content: (
      <div className="st-tools">
        <Tabs label="Tools" value={tool} onChange={(id) => go({channel: channel.id, slug, tab: 'tools', item: id})}
          tabs={tools.map((t) => ({...t, content: t.id === tool ? t.content : null}))} />
      </div>
    )}] : []),
  ];
  const about = paneTarget(ctx, tab, route.item);
  const next = pickStep(video);
  const live = video.runs.filter((r) => r.status === 'running' || r.status === 'queued').length;
  const pane = <ActivityPane ctx={ctx} onClose={wide ? () => setPaneOpen(false) : undefined} />;
  const auto = video.autopilot?.status === 'running';
  return (
    <div className={`st-video${wide && paneOpen ? ' has-pane' : ''}${roomy ? ' has-stages' : ''}${(tab === 'scenes' && route.item) || tab === 'watch' ? ' is-focus' : ''}`}>
      {roomy && (
        <aside className="st-stages-col">
          <a className="st-back" href={`#/${encodeURIComponent(channel.id)}`}><Icon name="arrow-left" size="sm" />All videos</a>
          <StageNav ctx={ctx} current={pickStep(video, tab === 'steps' ? route.item : undefined).stage} />
        </aside>
      )}
      <div className="st-page">
        <header className="st-head">
          <div className="st-head-title">
            <Text as="h1" variant="headline-m">{video.title}</Text>
            <div className="st-row st-wrap">
              <ProgressDots video={{progress: video.progress, current: next && {id: next.id, name: next.name, status: next.status}}} />
              <Text variant="body-s" tone="secondary">{video.progress.done} of {video.progress.total} steps approved</Text>
              <Text variant="caption" tone="secondary" className="st-mono st-head-extra">{video.dir}</Text>
            </div>
          </div>
          <div className="st-row st-wrap">
            {video.langs.length > 1 && (
              <SegmentedControl label="Language" value={ctx.lang} onChange={setLang} options={video.langs.map((l) => ({value: l, label: langName(l)}))} />
            )}
            <LanguagesButton ctx={ctx} languages={channel.languages ?? []} base={channel.baseLanguage ?? video.base} />
            {(!wide || !paneOpen) && <Button icon="refresh-cw" count={live || undefined} onClick={() => (wide ? setPaneOpen(true) : setSheet(true))} aria-expanded={wide ? paneOpen : sheet}>Activity</Button>}
          </div>
        </header>
        <AutopilotBar ctx={ctx} />
        {!auto && <NeedsYou ctx={ctx} />}
        <Tabs label="Video" value={tabs.some((t) => t.id === tab && !t.disabled) ? tab : 'steps'} onChange={(id) => go({channel: channel.id, slug, tab: id})}
          tabs={tabs.map((t) => ({...t, content: t.id === tab || (!tabs.some((x) => x.id === tab) && t.id === 'steps') ? t.content : null}))} />
      </div>
      {wide && paneOpen && <aside className="st-pane-col" aria-label="Activity">{pane}</aside>}
      {!wide && <Sheet open={sheet} onClose={() => setSheet(false)} title="Activity" side="right">{pane}</Sheet>}
      <ClaudeChat ctx={ctx} about={about} />
    </div>
  );
}

/** Which languages this video is made in. Continue Autopilot after adding one: it makes what is missing (Localize, Voice, Stills). */
function LanguagesButton({ctx, languages, base}: {ctx: VideoCtx; languages: string[]; base: string}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  if (languages.length < 2) return null;
  const others = languages.filter((l) => l !== base);
  const save = async () => {
    setBusy(true);
    try { const r = await api.setLanguages(ctx.channel, ctx.slug, [base, ...picked]); ctx.setVideo(r.video); setOpen(false); toast('Languages saved', {variant: 'success'}); }
    catch (e) { toast((e as Error).message, {variant: 'error'}); }
    finally { setBusy(false); }
  };
  return (
    <>
      <Button icon="settings" onClick={() => { setPicked(ctx.video.langs.filter((l) => l !== base)); setOpen(true); }}>Languages</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Languages of this video"
        actions={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save</Button></>}>
        <div className="st-stack" role="group" aria-label="Languages">
          <Checkbox label={`${langName(base)} (the original)`} checked onCheckedChange={() => undefined} />
          {others.map((l) => <Checkbox key={l} label={`Also ${langName(l)}`} checked={picked.includes(l)} onCheckedChange={(v) => setPicked(v ? [...picked, l] : picked.filter((x) => x !== l))} />)}
          <Text variant="body-s" tone="secondary">After adding a language press Continue Autopilot: it translates and voices it, which uses Claude. Taking one away stops work on it; files already made stay.</Text>
        </div>
      </Dialog>
    </>
  );
}

/**
 * "Needs you": what is waiting on the owner right now, each a link. Builders open a video to answer one question first:
 * what do I have to do? Steps to review, scenes to review, Claude replies to check, runs that failed.
 */
function NeedsYou({ctx}: {ctx: VideoCtx}) {
  const {video} = ctx;
  const steps = video.steps.filter((s) => s.status === 'review' || s.status === 'stale');
  const scenes = video.hasStoryboard ? video.scenes.filter((s) => s.status === 'none' || s.status === 'stale') : [];
  const replies = video.comments.filter((c) => c.status === 'addressed');
  const lastRun = new Map<string, (typeof video.runs)[number]>();
  for (const r of video.runs) { const p = lastRun.get(r.step); if (!p || (r.queuedAt ?? '') > (p.queuedAt ?? '')) lastRun.set(r.step, r); }
  const failed = [...lastRun.values()].filter((r) => r.status === 'failed');
  const items: {key: string; tone: 'warning' | 'danger'; icon: string; text: string; go: () => void}[] = [
    ...failed.map((r) => ({key: `f-${r.id}`, tone: 'danger' as const, icon: 'circle-x', text: `${r.label} failed`, go: () => ctx.open('steps', r.step)})),
    ...(steps.length ? [{key: 'steps', tone: 'warning' as const, icon: 'eye', text: steps.length === 1 ? `Review ${steps[0].name}` : `${steps.length} steps to review`, go: () => ctx.open('steps', steps[0].id)}] : []),
    ...(scenes.length ? [{key: 'scenes', tone: 'warning' as const, icon: 'image', text: `${scenes.length} scene${scenes.length > 1 ? 's' : ''} to review`, go: () => ctx.open('scenes', scenes[0].id)}] : []),
    ...(replies.length ? [{key: 'replies', tone: 'warning' as const, icon: 'message-circle', text: `${replies.length} Claude repl${replies.length > 1 ? 'ies' : 'y'} to check`, go: () => ctx.open('comments')}] : []),
  ];
  if (!items.length) return (
    <div className="st-needs is-clear" role="status"><Icon name="circle-check" size="sm" /><Text variant="body-s">Nothing waiting for you. Run the next step when you are ready.</Text></div>
  );
  return (
    <nav className="st-needs" aria-label="Needs you">
      <Text variant="body-s" className="st-needs-title"><strong>Needs you</strong></Text>
      <ul>
        {items.map((i) => (
          <li key={i.key}><button className={`st-need st-need-${i.tone}`} onClick={i.go}><Icon name={i.icon as any} size="sm" />{i.text}<Icon name="arrow-right" size="sm" /></button></li>
        ))}
      </ul>
    </nav>
  );
}
