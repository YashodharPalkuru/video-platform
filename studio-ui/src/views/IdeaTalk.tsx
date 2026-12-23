/** Talk one idea through with Claude before it starts: the idea on the left changes as you agree, the talk on the right. */
import {useEffect, useRef, useState} from 'react';
import {api, type IdeaView, type IdeasView} from '../api';
import {errText, useStudio} from '../App';
import {Composer} from '../parts/Composer';
import {IdeaCard, ideaTag} from '../parts/IdeaCard';
import {go, href} from '../route';

export function IdeaTalk({channel, id}: {channel: string; id: string}) {
  const {toast, title} = useStudio();
  const [view, setView] = useState<IdeasView | null>(null);
  const [idea, setIdea] = useState<IdeaView | null>(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    api.ideas(channel).then((v) => { setView(v); const i = v.ideas.find((x) => x.id === id) ?? null; setIdea(i); title(i ? `Idea · ${i.title}` : undefined); }, (e) => toast(errText(e), true));
  }, [channel, id, title, toast]);
  useEffect(() => { end.current?.scrollIntoView({block: 'end'}); }, [idea?.talk.length, busy]);
  if (!view) return <main className="talk"><span className="muted">Loading…</span></main>;
  if (!idea) return <main className="start"><div className="start-in"><p>This idea is gone (a new scout replaced it). <a href={href({page: 'ideas', channel})}>Back to ideas</a></p></div></main>;
  const send = async (t: string) => {
    setBusy(true);
    setIdea({...idea, talk: [...idea.talk, {role: 'owner', text: t, at: new Date().toISOString()}]});
    try { const r = await api.talkIdea(channel, id, t); setIdea(r.idea); setText(''); }
    catch (e) { setIdea(idea); setText(t); toast(errText(e), true); } finally { setBusy(false); }
  };
  const act = async (action: 'save' | 'unsave' | 'drop', reason?: string) => {
    try { const v = await api.ideaAction(channel, id, action, reason); if (action === 'drop') { toast('Dropped. The next scout reads this.'); go({page: 'ideas', channel}); return; } setIdea(v.ideas.find((x) => x.id === id) ?? idea); }
    catch (e) { toast(errText(e), true); }
  };
  const startIt = () => go({page: 'new', channel, slug: id});
  const sr = idea.series ? view.series.find((s) => s.id === idea.series!.id) : undefined;
  return (
    <main className="talk">
      <div className="group">
        <a className="mono" href={href({page: 'ideas', channel})}>← Ideas</a>
        <IdeaCard idea={idea} busy={busy} tag={ideaTag(idea, sr?.title)} onStart={startIt}
          onSave={() => void act(idea.status === 'saved' ? 'unsave' : 'save')} onDrop={(r) => void act('drop', r)} />
        {idea.versions.length ? <span className="muted">{idea.versions.length} earlier wording{idea.versions.length === 1 ? '' : 's'}: “{idea.versions.at(-1)!.title}”</span> : null}
      </div>
      <section className="talk-chat" aria-label="Talk it through">
        <span className="mono">Talk it through</span>
        <div className="talk-msgs" aria-live="polite">
          {!idea.talk.length ? <p className="muted">Ask anything, or say what to change: the angle, the audience, a shorter version, better sources. I rewrite the idea on the left; Start video when it is right.</p> : null}
          {idea.talk.map((m, k) => <div key={k} className={m.role === 'owner' ? 'me' : 'cl'}>{m.text}</div>)}
          {busy ? <div className="cl muted"><span className="dot live" /> Thinking…</div> : null}
          <div ref={end} />
        </div>
        <Composer placeholder="Make it about Delhi airport, and keep it under 3 minutes" onSend={send} busy={busy} autoFocus value={text} onValue={setText} />
      </section>
    </main>
  );
}
