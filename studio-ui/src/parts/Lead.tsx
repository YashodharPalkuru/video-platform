/**
 * The three Claude levels in the page: the video lead's card (what it remembers), "Open in Claude Code" for any saved
 * session (lead, worker run, chat), and the platform-issue report with its "Copy for Claude" button.
 */
import {useState} from 'react';
import {Button, Dialog, Icon, Popover, Text, useToast} from '../ui';
import type {IssueReport, LeadState} from '../../../src/studio/api-types';
import {api, viewer} from '../api';
import {ago} from '../format';
import type {VideoCtx} from '../views/VideoPage';

const quote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
/** Opens a saved session in Claude Code as a fork: you can read and ask without writing into the studio's own session. */
export const claudeCommand = (session: string, cwd?: string) => `${cwd ? `cd ${quote(cwd)} && ` : ''}claude --resume ${session} --fork-session`;

const copy = async (text: string) => {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    // Clipboard needs a secure context; 127.0.0.1 is one, but fall back for anything else.
    const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); return ok;
  }
};

/**
 * Open a saved Claude session (the lead, a run, a chat) with all its context: in Claude Desktop (the real session),
 * in Terminal (a fork), or copy the command. `busy`: a run uses it now, so Desktop waits (it can't fork).
 */
export function OpenInClaude({session, channel, cwd, busy, label = 'Open in Claude'}: {session: string; channel?: string; cwd?: string; busy?: boolean; label?: string}) {
  const toast = useToast();
  const open = async (where: 'desktop' | 'terminal') => {
    try { toast((await api.openSession(session, where, channel)).message, {variant: 'success'}); } catch (e) { toast((e as Error).message, {variant: 'error'}); }
  };
  return (
    <Popover label={`${label}: session ${session.slice(0, 8)}`} trigger={<span className="st-row"><Icon name="claude" size="sm" />{label}</span>} className="st-open-claude">
      <div className="st-open-menu">
        <Button size="sm" block icon="claude" disabled={busy} title={busy ? 'A run is using this session: pause Autopilot or wait' : undefined} onClick={() => open('desktop')}>Claude Desktop</Button>
        <Button size="sm" block icon="play" onClick={() => open('terminal')}>Terminal (a copy)</Button>
        <Button size="sm" block variant="ghost" icon="copy" onClick={async () => toast((await copy(claudeCommand(session, cwd))) ? 'Command copied. It opens a copy, so the studio keeps its own.' : 'Could not copy', {variant: 'success'})}>Copy command</Button>
        <Text variant="caption" tone="secondary">{busy ? 'Busy now: Desktop opens the real session, so it waits until the run ends.' : 'Desktop opens the real session. Terminal opens a copy.'}{viewer.remote ? ' Both open on the studio computer, not on this device.' : ''}</Text>
      </div>
    </Popover>
  );
}

/** The video lead: the one Claude session that stays with this video, briefs every Claude step and checks the result. */
export function LeadCard({ctx}: {ctx: VideoCtx}) {
  const lead = ctx.video.lead;
  if (!lead) return null;
  const k = lead.contextTokens ? Math.round(lead.contextTokens / 1000) : 0;
  return (
    <section className="st-lead" aria-label="Video lead">
      <div className="st-row st-wrap">
        <Icon name="claude" size="sm" />
        <Text as="h3" variant="label" className="st-grow">Video lead</Text>
        <OpenInClaude session={lead.session} channel={ctx.channel} cwd={ctx.video.root} busy={ctx.video.runs.some((r) => (r.status === 'running' || r.status === 'queued') && /^Lead /.test(r.label))} label="Open" />
      </div>
      <Text variant="caption" tone="secondary" className="st-mono">
        session {lead.session.slice(0, 8)} · {lead.turns ?? 0} turn{lead.turns === 1 ? '' : 's'}{k ? ` · ${k}k of 120k context` : ''}{lead.rollovers ? ` · handed over ${lead.rollovers}×` : ''}
      </Text>
      {lead.notes
        ? <details className="st-lead-notes"><summary><Text variant="body-s">What it remembers{lead.notesAt ? ` · ${ago(lead.notesAt)}` : ''}</Text></summary><Text as="p" variant="body-s" className="st-chat-text">{lead.notes}</Text></details>
        : <Text variant="body-s" tone="secondary">No notes yet. It writes them as it briefs and checks each Claude step.</Text>}
    </section>
  );
}

/** A report the owner pastes into Claude Code: shown in full, with one copy button. */
export function ReportDialog({report, onClose}: {report: IssueReport | null; onClose: () => void}) {
  const toast = useToast();
  return (
    <Dialog open={!!report} onClose={onClose} title="Platform issue report" wide
      actions={<>
        <Button onClick={onClose}>Close</Button>
        <Button variant="primary" icon="copy" onClick={async () => { if (report && await copy(report.text)) toast('Copied. Paste it into Claude Code in the video-platform repo.', {variant: 'success'}); }}>Copy for Claude</Button>
      </>}>
      {report && <>
        <Text as="p" variant="body-s" tone="secondary">The studio doesn't fix itself. This bundles the step, the error, the log, Autopilot's last calls and every repo's commit{report.file ? '. A copy is saved in the channel\'s out/studio/reports folder' : ''}.</Text>
        <pre className="st-log st-report" tabIndex={0} aria-label="Report text">{report.text}</pre>
      </>}
    </Dialog>
  );
}

/** "Report platform issue": builds the report for a step or run and opens it. */
export function ReportButton({ctx, step, run, variant = 'ghost'}: {ctx: VideoCtx; step?: string; run?: string; variant?: 'ghost' | 'secondary'}) {
  const toast = useToast();
  const [report, setReport] = useState<IssueReport | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button size="sm" variant={variant} icon="triangle-alert" loading={busy}
        onClick={async () => { setBusy(true); try { setReport(await api.report(ctx.channel, ctx.slug, {step, run})); } catch (e) { toast((e as Error).message, {variant: 'error'}); } finally { setBusy(false); } }}>
        Report platform issue
      </Button>
      <ReportDialog report={report} onClose={() => setReport(null)} />
    </>
  );
}
