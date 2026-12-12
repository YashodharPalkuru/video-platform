/** Channel overview: every video with its current step, plus the channel's extension panels (ledger, analytics...). */
import {Badge, Card, EmptyState, Progress, Table, Tabs, Text} from '@studio/monodot-react';
import type {ChannelInfo, WorkspaceInfo} from '../../../src/studio/api-types';
import {go} from '../route';
import {Status} from '../status';
import {ago, langName} from '../format';
import {ExtensionPanel} from './ExtensionPanel';
import {useState} from 'react';

export function ChannelPage({channel, ws}: {channel: ChannelInfo; ws: WorkspaceInfo}) {
  const [tab, setTab] = useState('videos');
  if (channel.error) return <EmptyState title={`${channel.name}: channel.yaml has a problem`} body={channel.error} />;
  const waiting = channel.videos.filter((v) => v.current && (v.current.status === 'review' || v.current.status === 'stale')).length;
  const videos = (
    <div className="st-stack">
      <div className="st-stats">
        <Card label="Videos" value={channel.videos.length} />
        <Card label="Waiting for you" value={waiting} />
        <Card label="Open comments" value={channel.videos.reduce((a, v) => a + v.openComments, 0)} />
      </div>
      {channel.videos.length ? (
        <Table caption="Videos" rowKey="slug" rows={channel.videos.map((v) => ({...v, key: v.slug}))} columns={[
          {key: 'title', label: 'Video', render: (v) => <a href={`#/${channel.id}/${v.slug}`} className="st-link-strong">{v.title}</a>},
          {key: 'current', label: 'Next', render: (v) => v.current ? <span className="st-row"><Text variant="body-s">{v.current.name}</Text><Status value={v.current.status} /></span> : <Text variant="body-s">Done</Text>},
          {key: 'progress', label: 'Approved', render: (v) => <span className="st-row"><Progress label={`${v.progress.done} of ${v.progress.total} steps approved`} value={v.progress.done} max={v.progress.total} variant="dots" segments={v.progress.total} /></span>},
          {key: 'langs', label: 'Languages', render: (v) => v.langs.map(langName).join(', ')},
          {key: 'updated', label: 'Changed', render: (v) => ago(v.updated)},
        ]} />
      ) : <EmptyState title="No videos yet" body={`Create a folder under videos/ (or run the topic skill) and it shows up here.`} />}
      <Text variant="caption" tone="secondary">Extensions: {ws.extensions.map((e) => e.id).join(', ') || 'none'} · Claude: {ws.claude?.available ? `${ws.claude.version ?? ''} ${ws.claude.auth ?? ''}` : 'not checked'}</Text>
    </div>
  );
  const panels = channel.panels ?? [];
  return (
    <div className="st-page">
      <header className="st-head">
        <div>
          <Text variant="caption" tone="secondary">{channel.handle ?? channel.id}</Text>
          <Text as="h1" variant="headline-m">{channel.name}</Text>
        </div>
        <div className="st-row">{(channel.languages ?? []).map((l) => <Badge key={l} variant="outline">{langName(l)}</Badge>)}</div>
      </header>
      {panels.length ? (
        <Tabs label="Channel" value={tab} onChange={setTab} tabs={[
          {id: 'videos', label: 'Videos', content: tab === 'videos' ? videos : null},
          ...panels.map((p) => ({id: `${p.ext}:${p.id}`, label: p.title, content: tab === `${p.ext}:${p.id}` ? <ExtensionPanel channel={channel.id} panel={p} /> : null})),
        ]} />
      ) : videos}
    </div>
  );
}
