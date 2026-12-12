/** Draws an extension's panel (src/studio/extension.ts): data sections, no extension code runs in the browser. */
import {useEffect, useState} from 'react';
import {Alert, Button, Card, Skeleton, Table, Text, useToast} from '@studio/monodot-react';
import type {PanelRef} from '../../../src/studio/api-types';
import type {PanelView, Section} from '../../../src/studio/extension';
import {api} from '../api';
import {Markdown} from '../parts/Markdown';
import {FileView} from '../parts/FileView';
import {useConfirm} from '../parts/Confirm';

export function ExtensionPanel({channel, slug, panel, refreshKey, onRun}: {channel: string; slug?: string; panel: PanelRef; refreshKey?: unknown; onRun?: () => void}) {
  const [view, setView] = useState<PanelView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setErr(null); api.panel(channel, panel, slug).then(setView, (e) => setErr(e.message)); }, [channel, slug, panel.ext, panel.id, refreshKey]);
  if (err) return <Alert variant="error" title={`${panel.title} failed`}>{err}</Alert>;
  if (!view) return <Skeleton height={160} />;
  return <div className="st-stack">{view.sections.map((s, i) => <SectionView key={i} s={s} channel={channel} slug={slug} panel={panel} onRun={onRun} />)}</div>;
}

function SectionView({s, channel, slug, panel, onRun}: {s: Section; channel: string; slug?: string; panel: PanelRef; onRun?: () => void}) {
  const toast = useToast();
  const ask = useConfirm();
  const [open, setOpen] = useState<string | null>(null);
  const body = (() => {
    switch (s.kind) {
      case 'stats': return <div className="st-stats">{s.items.map((it) => <Card key={it.label} label={it.label} value={it.value}>{it.hint && <Text variant="caption" tone="secondary">{it.hint}</Text>}</Card>)}</div>;
      case 'table': return <Table caption={s.caption} columns={s.columns} rows={s.rows.map((r, i) => ({__k: i, ...r}))} rowKey="__k" empty={s.empty} />;
      case 'markdown': return <Markdown text={s.text} />;
      case 'alert': return s.variant === 'info' ? <Alert variant="info" title={s.title}>{s.text}</Alert> : <Alert variant={s.variant ?? 'neutral'} title={s.title}>{s.text}</Alert>;
      case 'files': return (
        <div className="st-filegrid">
          {s.items.map((f) => (
            <div key={f.path} className="st-fileitem">
              <button className="st-linkish" onClick={() => setOpen(open === f.path ? null : f.path)} aria-expanded={open === f.path}>{f.label}</button>
              {(open === f.path || f.kind === 'image') && <FileView channel={channel} path={f.path} kind={f.kind} />}
            </div>
          ))}
        </div>);
      case 'actions': return (
        <div className="st-stack">
        <div className="st-row st-wrap">
          {s.items.map((a) => (
            <Button key={a.id} variant={a.primary ? 'primary' : 'secondary'} disabled={!!a.disabled || !slug} title={a.disabled ?? (slug ? `vp ${a.vp.join(' ')}` : 'open a video to run this')}
              aria-describedby={a.disabled ? `why-${panel.ext}-${a.id}` : undefined}
              onClick={async () => {
                if (a.confirm && !(await ask({title: a.label, body: a.confirm, ok: a.label}))) return;
                try { await api.run(channel, slug!, {action: {ext: panel.ext, panel: panel.id, id: a.id}}); onRun?.(); toast(`${a.label}: queued`); }
                catch (e) { toast((e as Error).message, {variant: 'error'}); }
              }}>{a.label}</Button>
          ))}
        </div>
        {/* A disabled button cannot be focused or hovered on touch, so its reason is shown as text, not only as a tooltip. */}
        {s.items.filter((a) => a.disabled).map((a) => <Text key={a.id} id={`why-${panel.ext}-${a.id}`} variant="caption" tone="secondary">{a.label}: {a.disabled}</Text>)}
        </div>);
    }
  })();
  return <section className="st-section">{s.kind !== 'alert' && s.title && <Text as="h3" variant="title">{s.title}</Text>}{body}</section>;
}
