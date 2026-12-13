/**
 * Channel pages (13 Dec workflow redesign).
 * Home: what needs you (oldest first, one main button), then the pipeline board (columns are stages; a tag on each
 * card says who has the video now: Autopilot, Needs you, Manual), then what runs now.
 * Videos: every video in a table. Publish: videos at the Publish stage. Library and Insights: the channel's extension
 * panels placed there (`at`), e.g. Assets in Library, Costs, Queue and YouTube analytics in Insights.
 */
import {useState} from 'react';
import {Button, Checkbox, Dialog, EmptyState, Icon, Input, Table, Tabs, Text, Textarea, useToast} from '../ui';
import {api} from '../api';
import type {ChannelInfo, VideoSummary, WorkspaceInfo} from '../../../src/studio/api-types';
import {go, href, PAGE} from '../route';
import {ProgressDots, Status, LiveMark} from '../status';
import {ago, langName, useMedia} from '../format';
import {ExtensionPanel} from './ExtensionPanel';
import {HOLDER_WORD, holderOf, needsOf, type Holder} from '../needs';

export function ChannelPage({channel, ws, onCreated}: {channel: ChannelInfo; ws: WorkspaceInfo; onCreated: (slug: string) => void}) {
  const [creating, setCreating] = useState(false);
  if (channel.error) return <EmptyState title={`${channel.name}: channel.yaml has a problem`} body={channel.error} />;
  return (
    <div className="st-page">
      <header className="st-head">
        <div>
          <Text variant="body-s" tone="secondary">{[channel.handle, ...(channel.languages ?? []).map(langName)].filter(Boolean).join(' · ')}</Text>
          <Text as="h1" variant="headline-m">{channel.name}</Text>
        </div>
        <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>New video</Button>
      </header>
      <NewVideo channel={channel.id} languages={channel.languages ?? []} base={channel.baseLanguage} open={creating} onClose={() => setCreating(false)} onCreated={onCreated} />
      <Inbox channel={channel} />
      {channel.videos.length ? <Board channel={channel} /> : <EmptyState title="No videos yet" body="Start one with New video: give a working title and the idea. Autopilot can take it from there." />}
      <NowCards channel={channel} ws={ws} />
    </div>
  );
}

/** Needs you: one row per video waiting on the owner, oldest first. The oldest gets the one main button. */
function Inbox({channel}: {channel: ChannelInfo}) {
  const needs = needsOf(channel);
  if (!needs.length) return (
    <section className="st-inbox is-clear" aria-label="Needs you"><Icon name="circle-check" /><Text variant="body-s">Nothing needs you right now. Autopilot and your runs carry on; new calls show up here.</Text></section>
  );
  return (
    <section className="st-inbox" aria-labelledby="inbox-title">
      <div className="st-inbox-head"><span className="st-inbox-n">{needs.length}</span><Text as="h2" variant="title" id="inbox-title">{needs.length === 1 ? 'needs you' : 'need you'}</Text><Text variant="body-s" tone="secondary">oldest first</Text></div>
      <ul>
        {needs.map((n, i) => (
          <li key={n.video.slug} className="st-inbox-row">
            <div className="st-grow">
              <a className="st-link-strong" href={href({channel: channel.id, slug: n.video.slug})}>{n.video.title}</a>
              <Text variant="body-s" tone="secondary" className="st-inbox-why">{n.why}</Text>
            </div>
            {n.video.updated > 0 && <Text variant="caption" tone="secondary" className="st-nowrap">{ago(n.video.updated)}</Text>}
            <Button size="sm" variant={i === 0 ? 'primary' : 'secondary'} onClick={() => go(n.action === 'Watch the draft' ? {channel: channel.id, slug: n.video.slug, tab: 'watch'} : {channel: channel.id, slug: n.video.slug, ...(n.step ? {tab: 'steps', item: n.step} : {})})}>{n.action}</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const COLUMNS: {id: string; name: string; hint: string; has: (v: VideoSummary) => boolean}[] = [
  {id: 'ideas', name: 'Ideas', hint: 'Topic not picked yet', has: (v) => v.stage === 'plan' && v.progress.done === 0 && !v.live && v.pilot !== 'running'},
  {id: 'write', name: 'Plan and write', hint: 'Topic, research, script', has: (v) => v.stage === 'plan' || v.stage === 'write'},
  {id: 'picture', name: 'Picture', hint: 'Visuals, thumbnail', has: (v) => v.stage === 'picture'},
  {id: 'produce', name: 'Produce and publish', hint: 'Voice, render, check, upload', has: (v) => v.stage === 'produce' || v.stage === 'publish'},
  {id: 'done', name: 'Done', hint: 'Every step approved', has: (v) => v.stage === 'done'},
];
const HOLDER_ICON: Record<Holder, 'refresh-cw' | 'triangle-alert' | 'pencil' | 'clock' | 'circle-check'> = {auto: 'refresh-cw', need: 'triangle-alert', manual: 'pencil', idle: 'clock', done: 'circle-check'};

/** The pipeline: columns are stages, so a video sits in exactly one; the tag says who has it. */
function Board({channel}: {channel: ChannelInfo}) {
  const phone = useMedia('(max-width: 767px)');
  const placed = new Set<string>();
  const cols = COLUMNS.map((c) => {
    const videos = channel.videos.filter((v) => !placed.has(v.slug) && c.has(v));
    videos.forEach((v) => placed.add(v.slug));
    return {...c, videos};
  }).filter((c) => !phone || c.videos.length);
  return (
    <section className="st-board-wrap" aria-labelledby="board-title">
      <div className="st-row st-wrap"><Text as="h2" variant="title" id="board-title">Pipeline</Text><Text variant="body-s" tone="secondary">columns are stages · the tag says who has the video now</Text></div>
      <ol className="st-board">
        {cols.map((c) => (
          <li key={c.id} className="st-board-col" aria-label={`${c.name}: ${c.videos.length}`}>
            <div className="st-board-head"><Text variant="label">{c.name}</Text><Text variant="body-s" tone="secondary">{c.videos.length}</Text></div>
            <Text variant="caption" tone="secondary">{c.hint}</Text>
            <ul>
              {c.videos.map((v) => {
                const h = holderOf(v);
                return (
                  <li key={v.slug}>
                    <a className="st-card-video" href={href({channel: channel.id, slug: v.slug})}>
                      <span className="st-card-title">{v.title}</span>
                      <Text variant="caption" tone="secondary">{v.current ? `${v.current.name} · ` : ''}{v.progress.done} of {v.progress.total}</Text>
                      <span className={`st-holder is-${h}`}><Icon name={HOLDER_ICON[h]} size="sm" />{h === 'auto' && v.pilot === 'paused' ? 'Autopilot paused' : HOLDER_WORD[h]}</span>
                      <span className={`st-card-bar is-${h}`} aria-hidden="true"><span style={{width: `${(v.progress.done / Math.max(1, v.progress.total)) * 100}%`}} /></span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}

function NowCards({channel, ws}: {channel: ChannelInfo; ws: WorkspaceInfo}) {
  const live = channel.videos.filter((v) => v.live);
  const claudeOk = !!ws.claude?.available && !/not signed in/.test(ws.claude.auth ?? '');
  const comments = channel.videos.reduce((a, v) => a + v.openComments, 0);
  return (
    <ul className="st-homecards" aria-label="Right now">
      <li><div className="st-homecard">
        <Text variant="caption" tone="secondary">Running now</Text>
        {live.length ? live.slice(0, 2).map((v) => <a key={v.slug} className="st-link-strong" href={href({channel: channel.id, slug: v.slug})}>{v.title}</a>) : <span className="st-homecard-value">Nothing</span>}
        {live[0]?.live && <Text variant="caption" tone="secondary">{live[0].live.label}</Text>}
      </div></li>
      <li><a className="st-homecard" href={href({channel: PAGE.setup})}>
        <Text variant="caption" tone="secondary">Claude</Text>
        <span className={`st-homecard-value ${claudeOk ? 'st-homecard-ok' : 'st-homecard-warn'}`}><Icon name={claudeOk ? 'circle-check' : 'triangle-alert'} />{claudeOk ? 'Signed in' : 'Needs sign-in'}</span>
      </a></li>
      <li><a className="st-homecard" href={href({channel: channel.id, slug: PAGE.insights})}>
        <Text variant="caption" tone="secondary">Open comments · spend</Text>
        <span className="st-homecard-value">{comments} open<Icon name="arrow-right" /></span>
      </a></li>
    </ul>
  );
}

/** Videos: the full list, newest change first. */
export function VideosPage({channel}: {channel: ChannelInfo}) {
  const phone = useMedia('(max-width: 767px)');
  const videos = [...channel.videos].sort((a, b) => b.updated - a.updated);
  return (
    <div className="st-page">
      <header className="st-head"><Text as="h1" variant="headline-m">Videos</Text></header>
      {!videos.length ? <EmptyState title="No videos yet" body="Start one from Home with New video." /> : phone ? <VideoList channel={channel} videos={videos} /> : (
        <Table caption="Videos" rowKey="slug" rows={videos.map((v) => ({...v, key: v.slug}))} columns={[
          {key: 'title', label: 'Video', render: (v) => <span className="st-vtitle"><a href={href({channel: channel.id, slug: v.slug})} className="st-link-strong">{v.title}</a><LiveMark live={v.live} /></span>},
          {key: 'holder', label: 'Who has it', render: (v) => { const h = holderOf(v); return <span className={`st-holder is-${h}`}><Icon name={HOLDER_ICON[h]} size="sm" />{HOLDER_WORD[h]}</span>; }},
          {key: 'current', label: 'Next', render: (v) => v.current ? <span className="st-row"><Text variant="body-s">{v.current.name}</Text><Status value={v.current.status} /></span> : <Text variant="body-s">Done</Text>},
          {key: 'progress', label: 'Approved', render: (v) => <span className="st-row"><ProgressDots video={v} /><Text variant="body-s" tone="secondary">{v.progress.done}/{v.progress.total}</Text></span>},
          {key: 'langs', label: 'Languages', render: (v) => v.langs.map(langName).join(', ')},
          {key: 'updated', label: 'Changed', render: (v) => ago(v.updated)},
        ]} />
      )}
    </div>
  );
}

/** Publish: the videos whose next step is in the Publish stage. Upload, Shorts and the pack live on each video. */
export function PublishPage({channel}: {channel: ChannelInfo}) {
  const ready = channel.videos.filter((v) => v.stage === 'publish');
  const done = channel.videos.filter((v) => v.stage === 'done');
  return (
    <div className="st-page">
      <header className="st-head"><div><Text as="h1" variant="headline-m">Publish</Text><Text variant="body-s" tone="secondary">Uploads are always private: you press Publish in YouTube Studio.</Text></div></header>
      <section className="st-stack" aria-labelledby="pub-ready">
        <Text as="h2" variant="title" id="pub-ready">Ready to publish · {ready.length}</Text>
        {ready.length ? <ul className="st-publist">{ready.map((v) => (
          <li key={v.slug}><a className="st-link-strong" href={href({channel: channel.id, slug: v.slug, tab: 'steps', item: 'stage:publish'})}>{v.title}</a><Text variant="body-s" tone="secondary">{v.current?.name} · {v.langs.map(langName).join(', ')}</Text></li>
        ))}</ul> : <Text variant="body-s" tone="secondary">No video has reached Publish yet.</Text>}
      </section>
      {done.length > 0 && (
        <section className="st-stack" aria-labelledby="pub-done">
          <Text as="h2" variant="title" id="pub-done">Done · {done.length}</Text>
          <ul className="st-publist">{done.map((v) => <li key={v.slug}><a href={href({channel: channel.id, slug: v.slug})}>{v.title}</a><Text variant="body-s" tone="secondary">{ago(v.updated)}</Text></li>)}</ul>
        </section>
      )}
    </div>
  );
}

/** Library or Insights: the channel panels placed there (Insights also takes panels with no place). */
export function PanelsPage({channel, at, title}: {channel: ChannelInfo; at: 'library' | 'insights'; title: string}) {
  const panels = (channel.panels ?? []).filter((p) => (p.at ?? 'insights') === at).sort((a, b) => a.order - b.order);
  const [tab, setTab] = useState(panels[0] ? `${panels[0].ext}:${panels[0].id}` : '');
  return (
    <div className="st-page">
      <header className="st-head"><Text as="h1" variant="headline-m">{title}</Text></header>
      {!panels.length ? <EmptyState title={`Nothing in ${title} yet`} body="Extensions add panels here (costs, queue, analytics, assets)." />
        : panels.length === 1 ? <ExtensionPanel channel={channel.id} panel={panels[0]} />
        : <Tabs label={title} value={tab} onChange={setTab} tabs={panels.map((p) => ({id: `${p.ext}:${p.id}`, label: p.title, content: tab === `${p.ext}:${p.id}` ? <ExtensionPanel channel={channel.id} panel={p} /> : null}))} />}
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
            <Text as="p" variant="body-s" tone="secondary">Start with one language to test cheaply. Add the others later from the video's ⋯ menu.</Text>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}

/** Phones: one row per video instead of a six-column table. */
function VideoList({channel, videos}: {channel: ChannelInfo; videos: VideoSummary[]}) {
  return (
    <ul className="st-vlist">
      {videos.map((v) => {
        const h = holderOf(v);
        return (
          <li key={v.slug}>
            <a href={href({channel: channel.id, slug: v.slug})}>
              <span className="st-vlist-title">{v.title}</span>
              <span className={`st-holder is-${h}`}><Icon name={HOLDER_ICON[h]} size="sm" />{HOLDER_WORD[h]}</span>
              <span className="st-row"><ProgressDots video={v} /><Text variant="caption" tone="secondary">{v.progress.done}/{v.progress.total} · {ago(v.updated)}</Text></span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

