/**
 * Shell, GitHub style: a header (home, where you are, Claude status, the channel profile menu), the video list on the
 * left, the page in the middle. Video pages add the Claude pane on the right (views/ClaudePane).
 * Pages: #/<channel> (videos), #/<channel>/<slug>/... (a video), #/<channel>/_profile, #/<channel>/_skills,
 * #/_setup, #/_new. With no channel yet, the studio opens on setup + new channel.
 */
import {useCallback, useEffect, useState} from 'react';
import {Alert, Icon, IconButton, NavList, Sheet, Skeleton, Text} from './ui';
import type {ChannelInfo, WorkspaceInfo} from '../../src/studio/api-types';
import {api, viewer} from './api';
import {go, href, PAGE, useRoute} from './route';
import {VideoPage} from './views/VideoPage';
import {ChannelPage} from './views/ChannelPage';
import {ProfileMenu} from './views/ProfileMenu';
import {SetupPage} from './views/SetupPage';
import {NewChannelPage} from './views/NewChannelPage';
import {ProfilePage} from './views/ProfilePage';
import {SkillsPage} from './views/SkillsPage';
import {StudioChat} from './views/StudioChat';
import {LiveMark, ProgressDots} from './status';
import {useMedia} from './format';

export function App() {
  const route = useRoute();
  const [ws, setWs] = useState<WorkspaceInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  /** Below 1012 px (Primer's "large") the video list folds into a sheet behind the menu button. */
  const narrow = useMedia('(max-width: 1011px)');
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [location.hash]);
  const load = useCallback(() => api.workspace().then((w) => { viewer.remote = !!w.client?.remote; setWs(w); setErr(null); return w; }, (e) => { setErr(e.message); return null; }), []);
  useEffect(() => { load(); }, [load]);
  // While any video has work going on, refresh the list so Home's running marks stay true.
  const busy = ws?.channels.some((c) => c.videos.some((v) => v.live));
  useEffect(() => { if (!busy) return; const t = setInterval(load, 4000); return () => clearInterval(t); }, [busy, load]);

  const special = route.channel === PAGE.setup || route.channel === PAGE.newChannel;
  const channel = special ? undefined : ws?.channels.find((c) => c.id === route.channel) ?? ws?.channels[0];
  useEffect(() => {
    if (!ws || special) return;
    if (!ws.channels.length) go({channel: PAGE.newChannel});
    else if (channel && route.channel !== channel.id) go({channel: channel.id});
  }, [ws, channel, route.channel, special]);
  const video = channel?.videos.find((v) => v.slug === route.slug);
  useEffect(() => { document.title = [video?.title, channel?.name, 'Video studio'].filter(Boolean).join(' · '); }, [channel, video]);

  if (err) return <div className="st-center"><Alert variant="error" title="Studio server not reachable">{err}</Alert></div>;
  if (!ws) return <div className="st-center"><Skeleton width={320} height={24} /></div>;

  const created = async (id: string) => { await load(); go({channel: id, slug: PAGE.profile, tab: 'start'}); };
  const page = route.channel === PAGE.setup ? <SetupPage />
    : route.channel === PAGE.newChannel ? <NewChannelPage first={!ws.channels.length} onCreated={created} />
    : !channel ? null
    : route.slug === PAGE.profile ? <ProfilePage key={channel.id} channel={channel} tab={route.tab} item={route.item} onSaved={load} />
    : route.slug === PAGE.skills ? <SkillsPage key={channel.id} channel={channel} />
    : route.slug ? <VideoPage key={`${channel.id}/${route.slug}`} channel={channel} slug={route.slug} route={route} onChanged={load} />
    : <ChannelPage channel={channel} ws={ws} onCreated={async (slug) => { await load(); go({channel: channel.id, slug}); }} />;

  const claudeOk = !!ws.claude?.available && !/not signed in/.test(ws.claude.auth ?? '');
  const side = channel && <VideoNav channel={channel} current={route.slug} ws={ws} />;
  return (
    <div className="st-app">
      <a className="st-skip" href="#st-main" onClick={(e) => { e.preventDefault(); document.getElementById('st-main')?.focus(); }}>Skip to content</a>
      <header className="st-header">
        {narrow && channel && <IconButton icon="menu" label="Videos" onClick={() => setMenu(true)} />}
        <a className="st-logo" href={href(channel ? {channel: channel.id} : {channel: PAGE.setup})} aria-label="Video studio home"><Icon name="video" size="md" /><span className="st-logo-word">Video studio</span></a>
        {channel && <nav aria-label="Breadcrumb" className="st-crumbs">
          <ol>
            <li><a href={href({channel: channel.id})} aria-current={!route.slug ? 'page' : undefined}>{channel.name}</a></li>
            {video && <li><a href={href({channel: channel.id, slug: video.slug})} aria-current="page">{video.title}</a></li>}
            {route.slug === PAGE.profile && <li><span aria-current="page">Profile</span></li>}
            {route.slug === PAGE.skills && <li><span aria-current="page">Skills and rules</span></li>}
          </ol>
        </nav>}
        <span className="st-grow" />
        {!claudeOk && <a className="st-header-warn" href={href({channel: PAGE.setup})} aria-label="Claude needs sign-in: open Setup"><Icon name="triangle-alert" /><span>Claude needs sign-in</span></a>}
        <ProfileMenu key={location.hash} ws={ws} channel={channel} />
      </header>
      {/* A video page shows its four stages on the left instead of the video list (switch videos in the breadcrumb or Home). */}
      <div className={`st-body${side && !narrow && !video ? '' : ' is-single'}`}>
        {side && (narrow ? <Sheet open={menu} onClose={() => setMenu(false)} title={channel!.name}>{side}</Sheet> : !video && <aside className="st-side">{side}</aside>)}
        <main id="st-main" tabIndex={-1} className="st-main">{page}</main>
      </div>
      {/* A video page has its own Claude (that video); everywhere else Claude watches every video (the orchestrator). */}
      {!route.slug?.match(/^[a-z0-9]/) && ws.channels.length > 0 && <StudioChat onChanged={load} />}
    </div>
  );
}

/** The channel's videos: title, then one dot per step (green approved, amber needs you, hollow to do). */
function VideoNav({channel, current, ws}: {channel: ChannelInfo; current?: string; ws: WorkspaceInfo}) {
  return (
    <div className="st-nav">
      <NavList aria-label="Videos">
        <NavList.Item href={href({channel: channel.id})} aria-current={!current ? 'page' : undefined}>
          <NavList.LeadingVisual><Icon name="eye" /></NavList.LeadingVisual>Overview
        </NavList.Item>
        <NavList.Group title="Videos">
          {channel.videos.map((v) => (
            <NavList.Item key={v.slug} href={href({channel: channel.id, slug: v.slug})} aria-current={v.slug === current ? 'page' : undefined}>
              <span className="st-nav-title">{v.title}</span>{v.live && <LiveMark live={v.live} compact />}
              <NavList.Description variant="block"><ProgressDots video={v} /></NavList.Description>
            </NavList.Item>
          ))}
        </NavList.Group>
      </NavList>
      <ul className="st-repos" aria-label="Workspace repos">
        {ws.repos.map((r) => <li key={r.path} title={`${r.path}${r.branch ? `\nbranch ${r.branch}` : ''}${r.changed ? `\n${r.changed} changed files` : ''}`}>
          <Text variant="caption" tone="secondary">{r.name}{r.branch ? ` · ${r.branch}` : ''}{r.changed ? ` · ${r.changed} changed` : ''}</Text>
        </li>)}
      </ul>
    </div>
  );
}
