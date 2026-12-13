/**
 * Shell, GitHub style: the top bar (views/Shell: channel switcher, Jump to, Needs you, Claude, You), the channel nav on
 * the left, the page in the middle. A video page brings its own stage list and the Activity pane (views/VideoPage).
 * Pages: #/<channel> (Home), #/<channel>/_videos, _publish, _library, _insights, _profile (Settings), _skills,
 * #/<channel>/<slug>/... (a video), #/_setup, #/_new. With no channel yet, the studio opens on setup + new channel.
 */
import {useCallback, useEffect, useState} from 'react';
import {Alert, Icon, IconButton, Sheet, Skeleton} from './ui';
import type {WorkspaceInfo} from '../../src/studio/api-types';
import {api, viewer} from './api';
import {go, href, PAGE, useRoute} from './route';
import {VideoPage} from './views/VideoPage';
import {ChannelPage, PanelsPage, PublishPage, VideosPage} from './views/ChannelPage';
import {ChannelNav, ChannelSwitcher, ClaudeButton, JumpTo, NeedsYouButton, YouMenu, channelPages} from './views/Shell';
import {SetupPage} from './views/SetupPage';
import {NewChannelPage} from './views/NewChannelPage';
import {ProfilePage} from './views/ProfilePage';
import {StudioChat} from './views/StudioChat';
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
    : route.slug === PAGE.skills ? <ProfilePage key={channel.id} channel={channel} tab="skills" onSaved={load} />
    : route.slug === PAGE.videos ? <VideosPage channel={channel} />
    : route.slug === PAGE.publish ? <PublishPage channel={channel} />
    : route.slug === PAGE.library ? <PanelsPage channel={channel} at="library" title="Library" />
    : route.slug === PAGE.insights ? <PanelsPage channel={channel} at="insights" title="Insights" />
    : route.slug ? <VideoPage key={`${channel.id}/${route.slug}`} channel={channel} slug={route.slug} route={route} onChanged={load} />
    : <ChannelPage channel={channel} ws={ws} onCreated={async (slug) => { await load(); go({channel: channel.id, slug}); }} />;

  const claudeOk = !!ws.claude?.available && !/not signed in/.test(ws.claude.auth ?? '');
  const pageName = route.slug === PAGE.profile || route.slug === PAGE.skills ? 'Settings' : route.slug && route.slug.startsWith('_') && channel ? channelPages(channel).find((p) => p.key === route.slug)?.label : undefined;
  // Setup and New channel belong to no channel: keep the last channel's menu and home link so there is a way back.
  const last = localStorage.getItem('vp-studio-channel');
  const home = channel ?? ws.channels.find((c) => c.id === last) ?? ws.channels[0];
  if (channel && last !== channel.id) localStorage.setItem('vp-studio-channel', channel.id);
  const side = home && !video && <ChannelNav channel={home} route={special ? {...route, slug: '_none'} : route} />;
  return (
    <div className="st-app">
      <a className="st-skip" href="#st-main" onClick={(e) => { e.preventDefault(); document.getElementById('st-main')?.focus(); }}>Skip to content</a>
      <header className="st-header">
        {narrow && side && <IconButton icon="menu" label="Channel menu" onClick={() => setMenu(true)} />}
        <a className="st-logo" href={href(home ? {channel: home.id} : {channel: PAGE.setup})} aria-label="Video studio home"><Icon name="video" size="md" /><span className="st-logo-word">Video studio</span></a>
        {ws.channels.length > 0 && <span className="st-sep" aria-hidden="true">/</span>}
        {ws.channels.length > 0 && <ChannelSwitcher ws={ws} channel={home} />}
        {special && <nav aria-label="Breadcrumb" className="st-crumbs"><ol><li><span aria-current="page">{route.channel === PAGE.setup ? 'Setup' : 'New channel'}</span></li></ol></nav>}
        {channel && (video || pageName) && <nav aria-label="Breadcrumb" className="st-crumbs">
          <ol>
            {video && <li><a href={href({channel: channel.id, slug: video.slug})} aria-current="page">{video.title}</a></li>}
            {!video && pageName && <li><span aria-current="page">{pageName}</span></li>}
          </ol>
        </nav>}
        <span className="st-grow" />
        {!claudeOk && <a className="st-header-warn" href={href({channel: PAGE.setup})} aria-label="Claude needs sign-in: open Setup"><Icon name="triangle-alert" /><span>Claude needs sign-in</span></a>}
        {home && <JumpTo ws={ws} channel={home} route={route} />}
        <NeedsYouButton channel={home} />
        {ws.channels.length > 0 && <ClaudeButton />}
        <YouMenu key={location.hash} ws={ws} />
      </header>
      {/* Channel pages: the channel nav on the left. A video page shows its five stages there instead. */}
      <div className={`st-body${side && !narrow ? '' : ' is-single'}`}>
        {side && (narrow ? <Sheet open={menu} onClose={() => setMenu(false)} title={home!.name}>{side}</Sheet> : <aside className="st-side">{side}</aside>)}
        <main id="st-main" tabIndex={-1} className="st-main">{page}</main>
      </div>
      {/* A video page has its own Claude (that video); everywhere else Claude watches every video (the orchestrator). */}
      {!route.slug?.match(/^[a-z0-9]/) && ws.channels.length > 0 && <StudioChat onChanged={load} />}
    </div>
  );
}
