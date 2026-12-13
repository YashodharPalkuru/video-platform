/** Approve / ask for changes on a step or a scene. "Changes" always carries a comment: that is what the next run reads. */
import {useState, type ReactNode} from 'react';
import {Button, Textarea, useToast} from '../ui';
import type {DecisionState} from '../../../src/studio/api-types';
import {api} from '../api';
import type {VideoCtx} from '../views/VideoPage';
import {appendSpoken, MicButton} from './Dictation';
import {useDraft} from '../format';

/** quiet: secondary buttons, for grids where a filled button on every card would shout. extra: more buttons in the same row. */
/** blocked: why Approve is off (e.g. the render fails the visual standard); the server refuses it too. */
/** onDecided: after a decision is saved (Autopilot's stop card continues Autopilot from there). labels: other button words. */
/** changesFirst: Ask for changes is the main button (a step that failed its check). lead: a main button before Approve (Approve turns secondary). */
export function Decide({ctx, kind, id, state, lang, size = 'md', step, quiet, extra, blocked, onDecided, approveLabel, changesFirst, lead}: {ctx: VideoCtx; kind: 'step' | 'scene'; id: string; state: DecisionState | string; lang?: string; size?: 'md' | 'sm'; step?: string; quiet?: boolean; extra?: ReactNode; blocked?: string; onDecided?: (status: 'approved' | 'changes' | null) => void | Promise<void>; approveLabel?: string; changesFirst?: boolean; lead?: ReactNode}) {
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [text, setText] = useDraft(`changes:${ctx.channel}/${ctx.slug}/${kind}/${id}/${lang ?? ''}`);
  const [busy, setBusy] = useState<string | null>(null);
  const decide = async (status: 'approved' | 'changes' | null) => {
    setBusy(status ?? 'clear');
    try {
      if (status === 'changes') {
        const {comment} = await api.comment(ctx.channel, ctx.slug, {text, ...(kind === 'step' ? {step: id} : {scene: id, lang, step: step ?? 'visuals'})});
        ctx.upsertComment(comment);
      }
      const r = await api.decide(ctx.channel, ctx.slug, kind, id, status, status === 'changes' ? text : undefined);
      ctx.setVideo(r.video);
      if (r.gate) toast(r.gate.message, {variant: r.gate.ok ? 'neutral' : 'error', duration: r.gate.ok ? undefined : 10000});
      setAsking(false); setText('');
      await onDecided?.(status);
    } catch (e) { toast((e as Error).message, {variant: 'error'}); }
    finally { setBusy(null); }
  };
  if (asking) return (
    <div className="st-decide-ask">
      <Textarea label={kind === 'scene' ? `What should change in ${id}?` : 'What should change?'} rows={3} value={text} autoFocus onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && text.trim()) decide('changes'); if (e.key === 'Escape') setAsking(false); }} />
      <div className="st-row st-end">
        <MicButton what="the change request" onText={(w) => setText((t) => appendSpoken(t, w))} />
        <span className="st-grow" />
        <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>Cancel</Button>
        <Button size="sm" variant="primary" icon="send" disabled={!text.trim()} loading={busy === 'changes'} onClick={() => decide('changes')}>Ask for changes</Button>
      </div>
    </div>
  );
  return (
    <div className="st-row st-wrap st-decide">
      {lead}
      {changesFirst && <Button size={size} variant="primary" icon="pencil" onClick={() => setAsking(true)}>Ask for changes</Button>}
      {state !== 'approved' && <Button size={size} variant={quiet || changesFirst || lead ? 'secondary' : 'primary'} className={quiet ? 'st-approve-quiet' : undefined} icon="check" loading={busy === 'approved'} disabled={!!blocked} title={blocked} onClick={() => decide('approved')}>{approveLabel ?? (state === 'stale' ? 'Approve again' : 'Approve')}</Button>}
      {!changesFirst && <Button size={size} variant={quiet ? 'ghost' : 'secondary'} icon="pencil" onClick={() => setAsking(true)}>{quiet ? 'Changes' : 'Ask for changes'}</Button>}
      {(state === 'approved' || state === 'changes' || state === 'stale') && <Button size={size} variant="ghost" loading={busy === 'clear'} onClick={() => decide(null)}>{quiet ? 'Undo' : 'Clear decision'}</Button>}
      {extra}
    </div>
  );
}
