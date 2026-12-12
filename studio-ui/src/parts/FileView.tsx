/** Shows one output file by kind: markdown, image, video, audio, JSON, claims or plain text. */
import {useEffect, useState} from 'react';
import {Alert, Skeleton} from '../ui';
import {api} from '../api';
import {Markdown} from './Markdown';
import {ImageViewer} from './ImageViewer';
import type {OutputKind} from '../../../src/studio/api-types';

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
