/** Shell: channel + video list on the left, the selected video on the right. Data: /api/workspace, then /api/.../videos/<slug>. */
import {useCallback, useEffect, useState} from 'react';
import {Alert, EmptyState, SegmentedControl, Select, Sidebar, Skeleton, Text, useTheme} from '@studio/monodot-react';
import type {WorkspaceInfo} from '../../src/studio/api-types';
import {api} from './api';
import {go, useRoute} from './route';
import {VideoPage} from './views/VideoPage';
import {ChannelPage} from './views/ChannelPage';

export function App() {
  const route = useRoute();
  const [ws, setWs] = useState<WorkspaceInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => api.workspace().then((w) => { setWs(w); setErr(null); }, (e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const channel = ws?.channels.find((c) => c.id === route.channel) ?? ws?.channels[0];
  useEffect(() => { if (ws && channel && !route.channel) go({channel: channel.id}); }, [ws, channel, route.channel]);

  if (err) return <div className="st-center"><Alert variant="error" title="Studio server not reachable">{err}</Alert></div>;
  if (!ws) return <div className="st-center"><Skeleton width={320} height={24} /></div>;
  if (!channel) return <div className="st-center"><EmptyState title="No channel in this workspace" body="Add a channel repo folder (with channel.yaml) next to workspace.yaml, then run vp workspace init." /></div>;

  const items = channel.videos.map((v) => ({id: v.slug, icon: 'file' as const, label: v.title, badge: `${v.progress.done}/${v.progress.total}`}));
  return (
    <div className="st-app">
      <Sidebar className="st-side" label="Videos" items={items} value={route.slug ?? ''} onChange={(slug) => go({channel: channel.id, slug})}
        header={
          <div className="st-side-head">
            <button className="st-brand" onClick={() => go({channel: channel.id})}><span className="st-brand-dot" aria-hidden />Video studio</button>
            {ws.channels.length > 1
              ? <Select label="Channel" value={channel.id} onChange={(e) => go({channel: e.target.value})} options={ws.channels.map((c) => ({value: c.id, label: c.name}))} />
              : <Text variant="label" tone="secondary">{channel.name}</Text>}
          </div>}
        footer={<SideFoot ws={ws} />}
      />
      <main className="st-main">
        {route.slug
          ? <VideoPage key={`${channel.id}/${route.slug}`} channel={channel} slug={route.slug} route={route} onChanged={load} />
          : <ChannelPage channel={channel} ws={ws} onCreated={async (slug) => { await load(); go({channel: channel.id, slug}); }} />}
      </main>
    </div>
  );
}

function SideFoot({ws}: {ws: WorkspaceInfo}) {
  const {preference, setTheme} = useTheme({fallback: 'dark'});
  return (
    <div className="st-side-foot">
      <ul className="st-repos" aria-label="Workspace repos">
        {ws.repos.map((r) => (
          <li key={r.path} title={`${r.path}${r.branch ? `\nbranch ${r.branch}` : ''}${r.changed ? `\n${r.changed} changed files` : ''}`}>
            <Text variant="caption" tone="secondary">{r.name}{r.changed ? ' •' : ''}</Text>
          </li>
        ))}
      </ul>
      <SegmentedControl label="Theme" fill value={preference} onChange={(v) => setTheme(v as 'light' | 'dark' | 'system')}
        options={[{value: 'light', label: 'Light'}, {value: 'dark', label: 'Dark'}, {value: 'system', label: 'Auto', description: 'Follow the system setting'}]} />
    </div>
  );
}
