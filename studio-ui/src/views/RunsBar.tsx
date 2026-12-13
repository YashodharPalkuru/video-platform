/** Runs of this video: the live one with its log, then recent ones. The page polls while anything is queued or running. */
import {useEffect, useRef, useState} from 'react';
import {Button, Icon, Text, useToast} from '../ui';
import type {RunState} from '../../../src/studio/api-types';
import {withoutPrompt} from '../../../src/studio/log';
import type {VideoCtx} from './VideoPage';
import {api} from '../api';
import {ago} from '../format';
import {RunStatus} from '../status';
import {OpenInClaude, ReportButton} from '../parts/Lead';

const WORD: Record<RunState['status'], string> = {running: 'Running', queued: 'Queued', done: 'Finished', failed: 'Failed', stopped: 'Stopped'};

export function RunsBar({ctx}: {ctx: VideoCtx}) {
  const runs = ctx.video.runs;
  const live = runs.filter((r) => r.status === 'running' || r.status === 'queued');
  const recent = runs.filter((r) => r.status !== 'running' && r.status !== 'queued').slice(0, 5);
  const [open, setOpen] = useState<string | null>(null);
  // When the newest run fails, open its log: the reason is the first thing the owner needs.
  const failedId = !live.length && recent[0]?.status === 'failed' ? recent[0].id : null;
  useEffect(() => { if (failedId) setOpen(failedId); }, [failedId]);
  if (!runs.length) return null;
  return (
    <section className="st-runs" aria-label="Runs">
      {live.map((r) => <RunRow key={r.id} ctx={ctx} r={r} open onToggle={() => {}} />)}
      {recent.length > 0 && (
        <details className="st-runs-recent" open={!live.length && recent[0]?.status === 'failed'}>
          <summary><Text variant="body-s" tone="secondary">Recent runs · last {recent[0].label} {WORD[recent[0].status].toLowerCase()} {ago(recent[0].endedAt)}</Text></summary>
          {recent.map((r) => <RunRow key={r.id} ctx={ctx} r={r} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />)}
        </details>
      )}
    </section>
  );
}

/** 1234 -> 1.2k, 1234567 -> 1.2M */
const fmtTokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));

function RunRow({ctx, r, open, onToggle}: {ctx: VideoCtx; r: RunState; open: boolean; onToggle: () => void}) {
  const toast = useToast();
  const log = useRef<HTMLPreElement>(null);
  useEffect(() => { if (open && log.current) log.current.scrollTop = log.current.scrollHeight; }, [open, r.log.length]);
  const live = r.status === 'running' || r.status === 'queued';
  return (
    <div className={`st-run st-run-${r.status}`}>
      <div className="st-row st-wrap">
        <Icon name={r.runner === 'claude' ? 'zap' : 'play'} size="sm" />
        <button className="st-run-title" onClick={onToggle} aria-expanded={open}>{r.label}</button>
        <RunStatus value={r.status} />
        <Text variant="caption" tone="secondary"><code>{r.command}</code></Text>
        <span className="st-grow" />
        {r.model && <Text variant="caption" tone="secondary" title="The Claude model this run actually used, as Claude Code reported it.">{r.model.replace(/^claude-/, '')}</Text>}
        {r.costUsd !== undefined && <Text variant="caption" tone="secondary" title={`Claude Code's own estimate at API prices. On a subscription this counts against your plan's usage limits, not money.${r.tokens ? `\nInput ${r.tokens.input.toLocaleString()} · output ${r.tokens.output.toLocaleString()} · cache read ${r.tokens.cacheRead.toLocaleString()} · cache write ${r.tokens.cacheWrite.toLocaleString()}` : ''}`}>{r.tokens ? `${fmtTokens(r.tokens.input + r.tokens.output + r.tokens.cacheRead + r.tokens.cacheWrite)} tokens · ` : ''}≈ ${r.costUsd.toFixed(2)} API-equivalent</Text>}
        <Text variant="caption" tone="secondary">{live ? (r.startedAt ? `started ${ago(r.startedAt)}` : 'waiting for the queue') : ago(r.endedAt)}</Text>
        {r.runner === 'claude' && r.session && <OpenInClaude session={r.session} channel={ctx.channel} cwd={ctx.video.root} busy={live} label="Open" />}
        {r.status === 'failed' && <ReportButton ctx={ctx} run={r.id} />}
        {live && <Button size="sm" variant="ghost" icon="x" onClick={async () => { await api.stopRun(r.id).catch((e) => toast(e.message, {variant: 'error'})); ctx.refresh(); }}>Stop</Button>}
      </div>
      {open && <pre ref={log} className="st-log" tabIndex={0} aria-label={`${r.label} log`} aria-live={live ? 'polite' : undefined}>{withoutPrompt(r.log).join('\n') || 'No output yet'}</pre>}
      {!live && r.result && open && <Text as="p" variant="body-s" className="st-run-result">{r.result}</Text>}
    </div>
  );
}
