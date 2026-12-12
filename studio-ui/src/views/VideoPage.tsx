/** One video: header, pipeline strip, and tabs (steps, scenes, watch, claims, comments, extension panels). */
import {useCallback, useEffect, useMemo, useState} from 'react';
import {Alert, Badge, Progress, SegmentedControl, Skeleton, Tabs, Text} from '@studio/monodot-react';
import type {ChannelInfo, Comment, VideoState} from '../../../src/studio/api-types';
import {api} from '../api';
import {go, Route} from '../route';
import {langName} from '../format';
import {StepsView} from './StepsView';
import {ScenesView} from './ScenesView';
import {WatchView} from './WatchView';
import {ClaimsView} from './ClaimsView';
import {CommentsView} from './CommentsView';
import {ExtensionPanel} from './ExtensionPanel';
import {RunsBar} from './RunsBar';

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
  const [lang, setLang] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try { const v = await api.video(channel.id, slug); setVideo(v); setErr(null); } catch (e) { setErr((e as Error).message); }
  }, [channel.id, slug]);
  useEffect(() => { refresh(); }, [refresh]);
  // Live while something runs; otherwise re-read when the window regains focus (files may have changed in an editor).
  const running = video?.runs.some((r) => r.status === 'running' || r.status === 'queued');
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
  return (
    <div className="st-page">
      <header className="st-head">
        <div className="st-head-title">
          <Text variant="caption" tone="secondary">{video.dir}</Text>
          <Text as="h1" variant="headline-m">{video.title}</Text>
          <div className="st-row">
            <Progress label={`${video.progress.done} of ${video.progress.total} steps approved`} value={video.progress.done} max={video.progress.total} variant="dots" segments={video.progress.total} />
            <Text variant="caption" tone="secondary">{video.progress.done} of {video.progress.total} approved</Text>
            {video.theme && <Badge variant="outline">{video.theme} video theme</Badge>}
          </div>
        </div>
        {video.langs.length > 1 && (
          <SegmentedControl label="Language" value={ctx.lang} onChange={setLang} options={video.langs.map((l) => ({value: l, label: langName(l)}))} />
        )}
      </header>
      <RunsBar ctx={ctx} />
      <Tabs label="Video" value={tabs.some((t) => t.id === tab) ? tab : 'steps'} onChange={(id) => go({channel: channel.id, slug, tab: id})}
        tabs={tabs.map((t) => ({...t, content: t.id === tab || (!tabs.some((x) => x.id === tab) && t.id === 'steps') ? t.content : null}))} />
    </div>
  );
}
