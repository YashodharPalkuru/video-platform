/** The claims sheet as a table: every number, its source and status. Verifying stays a person's job. */
import {useState} from 'react';
import {Chip, Table, Text} from '@studio/monodot-react';
import type {Claim} from '../../../src/studio/api-types';
import type {VideoCtx} from './VideoPage';

export function ClaimsView({ctx}: {ctx: VideoCtx}) {
  const claims = ctx.video.claims ?? [];
  const statuses = [...new Set(claims.map((c) => c.status ?? 'unknown'))];
  const [only, setOnly] = useState<string | null>(null);
  const rows = claims.filter((c) => !only || (c.status ?? 'unknown') === only);
  const verified = claims.filter((c) => c.verified).length;
  return (
    <div className="st-stack">
      <div className="st-row st-wrap">
        <Chip label={`All ${claims.length}`} selected={!only} onClick={() => setOnly(null)} />
        {statuses.map((s) => <Chip key={s} label={`${s.toLowerCase()} ${claims.filter((c) => (c.status ?? 'unknown') === s).length}`} selected={only === s} onClick={() => setOnly(s)} />)}
        <span className="st-grow" />
        <Text variant="body-s" tone="secondary">{verified} of {claims.length} verified by a person · edit <code>claims.json</code> to verify</Text>
      </div>
      <Table<Claim & {key: string}> caption="Claims" rowKey="key" rows={rows.map((c) => ({...c, key: c.id}))} columns={[
        {key: 'ref', label: 'Ref', render: (c) => <code>{c.ref ?? c.id}</code>},
        {key: 'text', label: 'Claim', render: (c) => <span className="st-claim">{c.text}{c.notes && <Text as="span" variant="body-s" tone="secondary" className="st-claim-note">{c.notes}</Text>}</span>},
        {key: 'status', label: 'Status', render: (c) => c.status ?? '—'},
        {key: 'confidence', label: 'Confidence', render: (c) => c.confidence ?? '—'},
        {key: 'sources', label: 'Sources', render: (c) => (c.sources ?? []).map((s, i) => <a key={i} href={s.url} target="_blank" rel="noreferrer" className="st-src">{s.publisher ?? new URL(s.url).hostname}</a>)},
        {key: 'scenes', label: 'Scenes', render: (c) => (c.scenes ?? []).map((id) => <button key={id} className="st-linkish" onClick={() => ctx.open('scenes', id)}>{id}</button>)},
        {key: 'verified', label: 'Verified', render: (c) => (c.verified ? 'Yes' : '—')},
      ]} />
    </div>
  );
}
