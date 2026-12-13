/** Channel overview: every video with its current step, plus the channel's extension panels (ledger, analytics...). */
import {Badge, Button, Checkbox, Dialog, EmptyState, Icon, Input, Table, Tabs, Text, Textarea, useToast} from '../ui';
import {api} from '../api';
import type {ChannelInfo, VideoSummary, WorkspaceInfo} from '../../../src/studio/api-types';
import {go, href, PAGE} from '../route';
import {ProgressDots, Status, statusLabel, LiveMark} from '../status';
import {ago, langName, useMedia} from '../format';
import {ExtensionPanel} from './ExtensionPanel';
import {useEffect, useState} from 'react';

export function ChannelPage({channel, ws, onCreated}: {channel: ChannelInfo; ws: WorkspaceInfo; onCreated: (slug: string) => void}) {
  const [tab, setTab] = useState('videos');
  const [creating, setCreating] = useState(false);
  const phone = useMedia('(max-width: 767px)');
  useEffect(() => { const on = (e: Event) => setTab((e as CustomEvent<string>).detail); addEventListener('st-channel-tab', on); return () => removeEventListener('st-channel-tab', on); }, []);
  if (channel.error) return <EmptyState title={`${channel.name}: channel.yaml has a problem`} body={channel.error} />;
    const videos = (
    <div className="st-stack">
      <NeedsYouHome channel={channel} onNew={() => setCreating(true)} />
      <HomeCards channel={channel} ws={ws} />
      {channel.videos.length ? (phone ? <VideoList channel={channel} /> : (
        <Table caption="Videos" rowKey="slug" rows={channel.videos.map((v) => ({...v, key: v.slug}))} columns={[
          {key: 'title', label: 'Video', render: (v) => <span className="st-vtitle"><a href={`#/${channel.id}/${v.slug}`} className="st-link-strong">{v.title}</a><LiveMark live={v.live} /></span>},
          {key: 'current', label: 'Next', render: (v) => v.current ? <span className="st-row"><Text variant="body-s">{v.current.name}</Text><Status value={v.current.status} /></span> : <Text variant="body-s">Done</Text>},
          {key: 'progress', label: 'Approved', render: (v) => <span className="st-row"><ProgressDots video={v} /><Text variant="body-s" tone="secondary">{v.progress.done}/{v.progress.total}</Text></span>},
          {key: 'langs', label: 'Languages', render: (v) => v.langs.map(langName).join(', ')},
          {key: 'updated', label: 'Changed', render: (v) => ago(v.updated)},
        ]} />
      )) : <EmptyState title="No videos yet" body="Start one with New video: give a working title and the idea, then run the Topic step." />}
      <Text variant="caption" tone="secondary">Extensions: {ws.extensions.map((e) => e.id).join(', ') || 'none'}</Text>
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
          <Button icon="plus" onClick={() => setCreating(true)}>New video</Button>
        </div>
      </header>
      <NewVideo channel={channel.id} languages={channel.languages ?? []} base={channel.baseLanguage} open={creating} onClose={() => setCreating(false)} onCreated={onCreated} />
      {panels.length ? (
        <Tabs label="Channel" value={tab} onChange={setTab} tabs={[
          {id: 'videos', label: 'Videos', content: tab === 'videos' ? videos : null},
          ...panels.map((p) => ({id: `${p.ext}:${p.id}`, label: p.title, content: tab === `${p.ext}:${p.id}` ? <ExtensionPanel channel={channel.id} panel={p} /> : null})),
        ]} />
      ) : videos}
    </div>
  );
}

function NewVideo({channel, languages, base, open, onClose, onCreated}: {channel: string; languages: string[]; base?: string; open: boolean; onClose: () => void; onCreated: (slug: string) => void}) {
  const [title, setTitle] = useState('');
  const [idea, setIdea] = useState('');
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState<string[]>([]);
  const toast = useToast();
  const others = languages.filter((l) => l !== (base ?? languages[0]));
  const slug = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const create = async () => {
    setBusy(true);
    try { const r = await api.newVideo(channel, {title, idea, languages: [base ?? languages[0], ...more].filter(Boolean)}); setTitle(''); setIdea(''); setMore([]); onClose(); onCreated(r.slug); }
    catch (e) { toast((e as Error).message, {variant: 'error'}); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title="New video"
      actions={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!slug} onClick={create}>Create</Button></>}>
      <div className="st-stack">
        <Input label="Working title" value={title} onChange={(e) => setTitle(e.target.value)} hint={slug ? `Folder: videos/${slug}/` : 'You can change it later'} autoFocus />
        <Textarea label="Idea" optional rows={3} value={idea} onChange={(e) => setIdea(e.target.value)} hint="A line or two for the Topic step: the angle, who it is for." />
        {others.length ? (
          <div className="st-stack" role="group" aria-label="Languages">
            <Text as="div" variant="label">Languages</Text>
            <Checkbox label={`${langName(base ?? languages[0])} (the original)`} checked onCheckedChange={() => undefined} />
            {others.map((l) => <Checkbox key={l} label={`Also ${langName(l)}`} checked={more.includes(l)} onCheckedChange={(v) => setMore(v ? [...more, l] : more.filter((x) => x !== l))} />)}
            <Text as="p" variant="body-s" tone="secondary">Start with one language to test cheaply. Add the others later with the Languages button on the video page.</Text>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}

/**
 * The home card: one number (how many things wait for you), one main button (the next one), and the list.
 * A video waits for you when its current step is ready for review or changed since approval, or Claude replied to a comment.
 */
function NeedsYouHome({channel, onNew}: {channel: ChannelInfo; onNew: () => void}) {
  const waits = (v: VideoSummary) => !!v.current && (v.current.status === 'review' || v.current.status === 'stale');
  const waiting = channel.videos.filter(waits).sort((a, b) => b.updated - a.updated);
  const comments = channel.videos.reduce((a, v) => a + v.openComments, 0);
  const next = waiting[0];
  return (
    <section className={`st-home${waiting.length ? '' : ' is-clear'}`} aria-labelledby="home-title">
      <div className="st-home-count">
        <span className="st-home-n">{waiting.length}</span>
        <div>
          <Text as="h2" variant="title" id="home-title">{waiting.length === 1 ? 'video needs you' : 'videos need you'}</Text>
          <Text variant="body-s" tone="secondary">{channel.videos.length} video{channel.videos.length === 1 ? '' : 's'} · {comments} open comment{comments === 1 ? '' : 's'}</Text>
        </div>
      </div>
      <div className="st-home-next">
        {next
          ? <Button variant="primary" size="lg" labelWrap trailingIcon="arrow-right" onClick={() => go({channel: channel.id, slug: next.slug, tab: 'steps', item: next.current!.id})}>Review {next.current!.name.toLowerCase()}: {next.title}</Button>
          : <Button variant="primary" size="lg" icon="plus" onClick={onNew}>New video</Button>}
        {!next && <Text variant="body-s" tone="secondary">Nothing waits for you. Start a video, or open one and run its next step.</Text>}
      </div>
      {waiting.length > 1 && (
        <ul className="st-home-list">
          {waiting.slice(1, 6).map((v) => (
            <li key={v.slug}>
              <a href={href({channel: channel.id, slug: v.slug, tab: 'steps', item: v.current!.id})}>
                <Icon name="eye" /><span className="st-grow">{v.title}</span><Text variant="caption" tone="secondary">{v.current!.name} · {statusLabel(v.current!.status).toLowerCase()}</Text>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Phones: one row per video (title, next step, dots) instead of a five-column table. */
function VideoList({channel}: {channel: ChannelInfo}) {
  return (
    <section aria-labelledby="vlist-title" className="st-vlist">
      <Text as="h2" variant="title" id="vlist-title">Videos</Text>
      <ul>
        {channel.videos.map((v) => (
          <li key={v.slug}>
            <a href={href({channel: channel.id, slug: v.slug})}>
              <span className="st-vlist-title">{v.title}</span>
              <LiveMark live={v.live} />
              <span className="st-row st-wrap">{v.current ? <><Text variant="body-s">{v.current.name}</Text><Status value={v.current.status} /></> : <Text variant="body-s">Done</Text>}</span>
              <span className="st-row"><ProgressDots video={v} /><Text variant="caption" tone="secondary">{v.progress.done}/{v.progress.total} · {ago(v.updated)}</Text></span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Claude ready?, open comments, and the spend tab: the three things to glance at before starting. */
function HomeCards({channel, ws}: {channel: ChannelInfo; ws: WorkspaceInfo}) {
  const claudeOk = !!ws.claude?.available && !/not signed in/.test(ws.claude.auth ?? '');
  const comments = channel.videos.reduce((a, v) => a + v.openComments, 0);
  const costs = (channel.panels ?? []).find((p) => p.id === 'costs' || p.ext === 'costs');
  return (
    <ul className="st-homecards" aria-label="Status">
      <li><a className="st-homecard" href={href({channel: PAGE.setup})}>
        <Text variant="caption" tone="secondary">Claude</Text>
        <span className={`st-homecard-value ${claudeOk ? 'st-homecard-ok' : 'st-homecard-warn'}`}><Icon name={claudeOk ? 'circle-check' : 'triangle-alert'} />{claudeOk ? 'Signed in' : 'Needs sign-in'}</span>
      </a></li>
      <li><div className="st-homecard">
        <Text variant="caption" tone="secondary">Open comments</Text>
        <span className="st-homecard-value">{comments}</span>
      </div></li>
      <li>{costs
        ? <a className="st-homecard" href="#" onClick={(e) => { e.preventDefault(); window.dispatchEvent(new CustomEvent('st-channel-tab', {detail: `${costs.ext}:${costs.id}`})); }}>
            <Text variant="caption" tone="secondary">Voice and spend</Text><span className="st-homecard-value">See costs<Icon name="arrow-right" /></span></a>
        : <div className="st-homecard"><Text variant="caption" tone="secondary">Videos in progress</Text><span className="st-homecard-value">{channel.videos.filter((v) => v.progress.done < v.progress.total).length}</span></div>}
      </li>
    </ul>
  );
}
