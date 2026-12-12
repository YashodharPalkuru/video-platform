/** Channel overview: every video with its current step, plus the channel's extension panels (ledger, analytics...). */
import {Badge, Button, Card, Dialog, EmptyState, Input, Progress, Table, Tabs, Text, Textarea, useToast} from '@studio/monodot-react';
import {api} from '../api';
import type {ChannelInfo, WorkspaceInfo} from '../../../src/studio/api-types';
import {go} from '../route';
import {Status} from '../status';
import {ago, langName} from '../format';
import {ExtensionPanel} from './ExtensionPanel';
import {useState} from 'react';

export function ChannelPage({channel, ws, onCreated}: {channel: ChannelInfo; ws: WorkspaceInfo; onCreated: (slug: string) => void}) {
  const [tab, setTab] = useState('videos');
  const [creating, setCreating] = useState(false);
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
          {key: 'progress', label: 'Approved', render: (v) => <span className="st-row"><Progress className="st-progress" label={`${v.progress.done} of ${v.progress.total} steps approved`} value={v.progress.done} max={v.progress.total} /><Text variant="body-s" tone="secondary">{v.progress.done}/{v.progress.total}</Text></span>},
          {key: 'langs', label: 'Languages', render: (v) => v.langs.map(langName).join(', ')},
          {key: 'updated', label: 'Changed', render: (v) => ago(v.updated)},
        ]} />
      ) : <EmptyState title="No videos yet" body="Start one with New video: give a working title and the idea, then run the Topic step." />}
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
        <div className="st-row st-wrap">
          {(channel.languages ?? []).map((l) => <Badge key={l} variant="outline">{langName(l)}</Badge>)}
          <Button variant="inverse" icon="plus" onClick={() => setCreating(true)}>New video</Button>
        </div>
      </header>
      <NewVideo channel={channel.id} open={creating} onClose={() => setCreating(false)} onCreated={onCreated} />
      {panels.length ? (
        <Tabs label="Channel" value={tab} onChange={setTab} tabs={[
          {id: 'videos', label: 'Videos', content: tab === 'videos' ? videos : null},
          ...panels.map((p) => ({id: `${p.ext}:${p.id}`, label: p.title, content: tab === `${p.ext}:${p.id}` ? <ExtensionPanel channel={channel.id} panel={p} /> : null})),
        ]} />
      ) : videos}
    </div>
  );
}

function NewVideo({channel, open, onClose, onCreated}: {channel: string; open: boolean; onClose: () => void; onCreated: (slug: string) => void}) {
  const [title, setTitle] = useState('');
  const [idea, setIdea] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const slug = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const create = async () => {
    setBusy(true);
    try { const r = await api.newVideo(channel, {title, idea}); setTitle(''); setIdea(''); onClose(); onCreated(r.slug); }
    catch (e) { toast((e as Error).message, {variant: 'error'}); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title="New video"
      actions={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="inverse" loading={busy} disabled={!slug} onClick={create}>Create</Button></>}>
      <div className="st-stack">
        <Input label="Working title" value={title} onChange={(e) => setTitle(e.target.value)} hint={slug ? `Folder: videos/${slug}/` : 'You can change it later'} autoFocus />
        <Textarea label="Idea" optional rows={3} value={idea} onChange={(e) => setIdea(e.target.value)} hint="A line or two for the Topic step: the angle, who it is for." />
      </div>
    </Dialog>
  );
}
