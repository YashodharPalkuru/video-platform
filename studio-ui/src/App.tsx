/**
 * Shell: video list on the left, a top bar with the channel profile menu (top right), the page below.
 * Pages: #/<channel> (videos), #/<channel>/<slug>/... (a video), #/<channel>/_profile, #/<channel>/_skills,
 * #/_setup, #/_new. With no channel yet, the studio opens on setup + new channel.
 */
import {useCallback, useEffect, useState} from 'react';
import {Alert, Sidebar, Skeleton} from '@studio/monodot-react';
import type {WorkspaceInfo} from '../../src/studio/api-types';
import {api} from './api';
import {go, PAGE, useRoute} from './route';
import {VideoPage} from './views/VideoPage';
import {ChannelPage} from './views/ChannelPage';
import {ProfileMenu} from './views/ProfileMenu';
import {SetupPage} from './views/SetupPage';
import {NewChannelPage} from './views/NewChannelPage';
import {ProfilePage} from './views/ProfilePage';
import {SkillsPage} from './views/SkillsPage';

export function App() {
  const route = useRoute();
  const [ws, setWs] = useState<WorkspaceInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => api.workspace().then((w) => { setWs(w); setErr(null); return w; }, (e) => { setErr(e.message); return null; }), []);
  useEffect(() => { load(); }, [load]);

  const special = route.channel === PAGE.setup || route.channel === PAGE.newChannel;
  const channel = special ? undefined : ws?.channels.find((c) => c.id === route.channel) ?? ws?.channels[0];
  useEffect(() => {
    if (!ws || special) return;
    if (!ws.channels.length) go({channel: PAGE.newChannel});
    else if (channel && route.channel !== channel.id) go({channel: channel.id});
  }, [ws, channel, route.channel, special]);
  useEffect(() => { document.title = `${channel ? `${channel.name} · ` : ''}Video studio`; }, [channel]);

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

  const items = (channel?.videos ?? []).map((v) => ({id: v.slug, icon: 'file' as const, label: v.title, badge: `${v.progress.done}/${v.progress.total}`}));
  return (
    <div className="st-app">
      <Sidebar className="st-side" label="Videos" items={items} value={route.slug ?? ''} onChange={(slug) => channel && go({channel: channel.id, slug})}
        header={
          <div className="st-side-head">
            <button className="st-brand" onClick={() => go(channel ? {channel: channel.id} : {channel: PAGE.setup})}><span className="st-brand-dot" aria-hidden />Video studio</button>
          </div>}
        footer={<ul className="st-repos" aria-label="Workspace repos">
          {ws.repos.map((r) => <li key={r.path} title={`${r.path}${r.branch ? `\nbranch ${r.branch}` : ''}${r.changed ? `\n${r.changed} changed files` : ''}`}>{r.name}{r.changed ? ' •' : ''}</li>)}
        </ul>}
      />
      <div className="st-main">
        <header className="st-topbar">
          <ProfileMenu key={location.hash} ws={ws} channel={channel} />
        </header>
        <main>{page}</main>
      </div>
    </div>
  );
}
