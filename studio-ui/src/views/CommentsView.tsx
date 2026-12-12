/** Every comment on the video, newest first: what is open, what a run addressed (check it), what is resolved. */
import {useState} from 'react';
import {Chip, EmptyState} from '@studio/monodot-react';
import type {Comment} from '../../../src/studio/api-types';
import type {VideoCtx} from './VideoPage';
import {CommentBox, CommentList} from '../parts/Comments';

export function CommentsView({ctx}: {ctx: VideoCtx}) {
  const all = [...ctx.video.comments].reverse();
  const [f, setF] = useState<Comment['status'] | 'all'>(all.some((c) => c.status === 'addressed') ? 'addressed' : 'open');
  const shown = all.filter((c) => f === 'all' || c.status === f);
  const n = (s: Comment['status']) => all.filter((c) => c.status === s).length;
  return (
    <div className="st-stack st-narrow">
      <div className="st-row st-wrap">
        <Chip label={`Open ${n('open')}`} selected={f === 'open'} onClick={() => setF('open')} />
        <Chip label={`Addressed ${n('addressed')}`} selected={f === 'addressed'} onClick={() => setF('addressed')} />
        <Chip label={`Resolved ${n('resolved')}`} selected={f === 'resolved'} onClick={() => setF('resolved')} />
        <Chip label={`All ${all.length}`} selected={f === 'all'} onClick={() => setF('all')} />
      </div>
      {shown.length ? <CommentList channel={ctx.channel} slug={ctx.slug} comments={shown} onChange={ctx.upsertComment} showTarget />
        : <EmptyState title={f === 'addressed' ? 'Nothing to check' : 'No comments here'} body="Comment on a step, a scene or a moment in the render. The next run of that step reads open comments." />}
      <CommentBox channel={ctx.channel} slug={ctx.slug} target={{}} onDone={ctx.upsertComment} placeholder="A note on the whole video" />
    </div>
  );
}
