/** Shows one output file by kind: markdown, image, video, audio, JSON, claims or plain text. */
import {useEffect, useState} from 'react';
import {Alert, Badge, Skeleton, Table, Text} from '../ui';
import {api} from '../api';
import {Markdown} from './Markdown';
import {ImageViewer} from './ImageViewer';
import type {OutputKind} from '../../../src/studio/api-types';
import type {WatchResult, WatchSection} from '../../../src/standard/watch';

export const kindOf = (path: string): OutputKind =>
  /\.md$/i.test(path) ? 'md' : /\.(png|jpe?g|webp|gif)$/i.test(path) ? 'image' : /\.mp4$/i.test(path) ? 'video' : /\.(wav|mp3|m4a)$/i.test(path) ? 'audio' : /\.json$/i.test(path) ? 'json' : 'text';

export function FileView({channel, path, kind = kindOf(path), version}: {channel: string; path: string; kind?: OutputKind; version?: number}) {
  const url = api.file(channel, path, version);
  if (kind === 'image') return <ImageFile url={url} path={path} />;
  if (kind === 'video') return <video className="st-file-video" src={url} controls preload="metadata" />;
  if (kind === 'audio') return <audio src={url} controls preload="none" />;
  return <TextFile channel={channel} path={path} kind={kind} version={version} />;
}

function TextFile({channel, path, kind, version}: {channel: string; path: string; kind: OutputKind; version?: number}) {
  const [text, setText] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setText(null); setErr(null); api.text(channel, path).then(setText, (e) => setErr(e.message)); }, [channel, path, version]);
  if (err) return <Alert variant="error">{err}</Alert>;
  if (text === null) return <Skeleton height={120} />;
  if (kind === 'md') return <Markdown text={text} />;
  if (kind === 'watch') { try { return <WatchView r={JSON.parse(text) as WatchResult} />; } catch { /* not JSON yet: show as text */ } }
  let shown = text;
  if (kind === 'json' || kind === 'storyboard' || kind === 'claims') { try { shown = JSON.stringify(JSON.parse(text), null, 2); } catch { /* show as is */ } }
  const big = shown.length > 200_000;
  return <pre className="st-pre">{big ? shown.slice(0, 200_000) + '\n… (cut: open the file to see the rest)' : shown}</pre>;
}

/** An image that opens in the studio's viewer (not a new tab). */
function ImageFile({url, path}: {url: string; path: string}) {
  const [open, setOpen] = useState(false);
  return <>
    <button className="st-file-image" onClick={() => setOpen(true)} aria-label={`Open ${path.split('/').pop()} in the viewer`}><img src={url} alt={path} loading="lazy" /></button>
    {open && <ImageViewer items={[{src: url, title: path}]} index={0} onIndex={() => {}} onClose={() => setOpen(false)} />}
  </>;
}

/** watch.json (the Watch gate, vp watch-gate): the panel's median scores per section and the faults it named. */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function WatchView({r}: {r: WatchResult}) {
  if (r.skipped) return <Text variant="body-s" tone="secondary">Not watched: {r.skipped}</Text>;
  const t = r.target;
  return <div className="st-watch">
    <Text as="p" variant="body-s" tone="secondary">
      {r.sections.length} section{r.sections.length === 1 ? '' : 's'}, {t.panel} blind reviewer{t.panel === 1 ? '' : 's'} each{r.model ? ` (${r.model})` : ''}. A section passes at median explains {t.explains} and overall {t.overall} of 10.{r.costUsd ? ` About $${r.costUsd.toFixed(2)} at API prices.` : ''}
    </Text>
    <Table<WatchSection> caption="Watched review per section" rowKey="id" rows={r.sections} columns={[
      {key: 'scenes', label: 'Scenes', render: (x) => <>{x.scenes.join(', ')}<br /><Text variant="caption" tone="secondary">{clock(x.from)}-{clock(x.to)}</Text></>},
      {key: 'pass', label: 'Result', render: (x) => <Badge variant={x.pass ? 'success' : 'danger'}>{x.pass ? 'Explains' : 'Below'}</Badge>},
      {key: 'explains', label: 'Explains', render: (x) => String(x.scores.explains)},
      {key: 'overall', label: 'Overall', render: (x) => `${x.overall}${x.spread >= 3 ? ` (spread ${x.spread})` : ''}`},
      {key: 'faults', label: 'Faults named', render: (x) => (x.faults.length ? <ul className="st-watch-faults">{x.faults.map((f) => <li key={f}>{f}</li>)}</ul> : 'none')},
      {key: 'sync', label: 'Sync', render: (x) => String(x.scores.sync)},
      {key: 'focus', label: 'Focus', render: (x) => String(x.scores.focus)},
      {key: 'continuity', label: 'Continuity', render: (x) => String(x.scores.continuity)},
      {key: 'calm', label: 'Calm', render: (x) => String(x.scores.calm)},
    ]} />
  </div>;
}
