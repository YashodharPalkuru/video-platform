/** Comment list + box. A comment is a note for the next run of the step's skill: it reads open ones and marks them addressed. */
import {useState} from 'react';
import {Button, Icon, Text, Textarea, useToast} from '../ui';
import type {Comment} from '../../../src/studio/api-types';
import {api} from '../api';
import {ago, secs, useDraft} from '../format';
import {appendSpoken, MicButton} from './Dictation';

export type CommentTarget = {step?: string; scene?: string; lang?: string; time?: number; file?: string};

export function CommentBox({channel, slug, target, onDone, placeholder, autoFocus}: {channel: string; slug: string; target: CommentTarget; onDone: (c: Comment) => void; placeholder?: string; autoFocus?: boolean}) {
  const [text, setText] = useDraft(`comment:${channel}/${slug}/${target.step ?? ''}/${target.scene ?? ''}/${target.lang ?? ''}/${target.file ?? ''}`);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const submit = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { const {comment} = await api.comment(channel, slug, {...target, text}); setText(''); onDone(comment); }
    catch (e) { toast((e as Error).message, {variant: 'error'}); }
    finally { setBusy(false); }
  };
  return (
    <div className="st-commentbox">
      <Textarea label="Comment" rows={2} value={text} placeholder={placeholder ?? 'What should change? The next run reads this.'} autoFocus={autoFocus}
        onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(); }} />
      <div className="st-row st-end">
        <MicButton what="the comment" onText={(w) => setText((t) => appendSpoken(t, w))} />
        <span className="st-grow" />
        <Text variant="caption" tone="secondary" className="st-kbd-hint">⌘↵ to send</Text>
        <Button size="sm" variant="secondary" icon="send" loading={busy} disabled={!text.trim()} onClick={submit}>Add comment</Button>
      </div>
    </div>
  );
}

const STATUS_TEXT: Record<Comment['status'], string> = {open: 'Open', addressed: 'Addressed, check it', resolved: 'Resolved'};

export function CommentList({channel, slug, comments, onChange, showTarget}: {channel: string; slug: string; comments: Comment[]; onChange: (c: Comment) => void; showTarget?: boolean}) {
  const toast = useToast();
  const set = async (c: Comment, status: Comment['status']) => {
    try { const r = await api.setComment(channel, slug, c.id, status); onChange(r.comment); }
    catch (e) { toast((e as Error).message, {variant: 'error'}); }
  };
  if (!comments.length) return null;
  return (
    <ul className="st-comments">
      {comments.map((c) => (
        <li key={c.id} className={`st-comment st-comment-${c.status}`}>
          <div className="st-row">
            <Text variant="label">{c.by}</Text>
            <Text variant="caption" tone="secondary">{ago(c.at)}</Text>
            {showTarget && <Text variant="caption" tone="secondary">{[c.step, c.scene, c.lang, c.time !== undefined ? `at ${secs(c.time)}` : ''].filter(Boolean).join(' · ')}</Text>}
            <span className="st-grow" />
            <Text variant="caption" className={c.status === 'addressed' ? 'st-accent' : undefined}>{c.status === 'addressed' && <Icon name="info" size="sm" />} {STATUS_TEXT[c.status]}</Text>
          </div>
          <Text as="p" variant="body-s" className="st-comment-text">{c.text}</Text>
          {c.reply && <Text as="p" variant="body-s" tone="secondary" className="st-reply"><Icon name="corner-down-left" size="sm" /> {c.reply}</Text>}
          <div className="st-row">
            {c.status !== 'resolved' && <Button size="sm" variant="ghost" icon="check" onClick={() => set(c, 'resolved')}>Resolve</Button>}
            {c.status !== 'open' && <Button size="sm" variant="ghost" icon="refresh-cw" onClick={() => set(c, 'open')}>Reopen</Button>}
          </div>
        </li>
      ))}
    </ul>
  );
}
