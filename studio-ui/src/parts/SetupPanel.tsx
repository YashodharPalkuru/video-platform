/**
 * A video's Set-up: what it is made with (template, format, styles, host, voice, music), who decided each part (the
 * template, the channel, the platform or the owner), and what would fit its story better. A change stays in this video.
 */
import {useCallback, useEffect, useState} from 'react';
import type {LibraryView, TemplateSummary, VideoSetup} from '../../../src/studio/api-types';
import {CHOICES, type ChoiceKey} from '../../../src/templates/choices';
import type {Source} from '../../../src/templates/defaults';
import {fitChanges} from '../../../src/templates/fit';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {Icon} from '../icons';
import {href} from '../route';
import {Decides, useLibrary, withChanges, type Changes} from './Decides';

export type SetupState = {s: VideoSetup | null; lib: LibraryView | null; set: (s: VideoSetup) => void; load: () => void};
export const useSetup = (channel: string, slug: string, updated?: number): SetupState => {
  const lib = useLibrary(channel);
  const [s, set] = useState<VideoSetup | null>(null);
  const load = useCallback(() => { api.videoSetup(channel, slug).then(set, () => {}); }, [channel, slug]);
  useEffect(load, [load, updated]);
  // A suggestion being worked out, or a change being set up: look again until it is done.
  const live = !!s && (s.fitting || s.settingUp);
  useEffect(() => { if (!live) return; const t = setInterval(load, 2500); return () => clearInterval(t); }, [live, load]);
  return {s, lib, set, load};
};

const WHO: Record<Source, string> = {template: 'Set by the template', channel: "This channel's default", platform: "The studio's default", you: 'You chose this'};
/** A video from before the studio recorded who chose what: it has the choice, not the source. */
const SET = 'Already set for this video';
/** The line under a choice. No guest style and no host plan are fine as they are: nothing is asked for them. */
const who = (k: ChoiceKey, by: Source | undefined, set: boolean) => {
  const text = by ? WHO[by] : set ? SET : k === 'guests' || k === 'plan' ? undefined : k === 'voice' ? 'Not chosen yet: you pick it at the Voice step' : 'Not chosen yet: I ask you';
  return text ? <span className="su-who">{text}</span> : null;
};
const titleOf = (lib: LibraryView, k: ChoiceKey, id: string) => (k === 'format' ? lib.formats : k === 'host' ? lib.hosts : lib.styles).find((x) => x.id === id)?.title ?? id;
/** The template the suggestion names, when the video does not follow it already. */
const otherTemplate = (s: VideoSetup) => (s.fit?.template && s.fit.template.id !== s.template?.id ? s.fit.template : undefined);

export function SetupPanel({channel, slug, setup, shotsMade, onLibrary, onClose, onSaved}: {onLibrary: () => void; channel: string; slug: string; setup: SetupState; shotsMade: boolean; onClose: () => void; onSaved: () => void}) {
  const {toast} = useStudio();
  const {s, lib} = setup;
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [mine, setMine] = useState<Changes>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => { api.templates().then((r) => setTemplates(r.templates), () => setTemplates([])); }, []);
  const change = async (c: Parameters<typeof api.changeSetup>[2]) => {
    if (shotsMade && !confirm('The shots of this video are already made. Change its set-up anyway? The lead reworks what this touches, and asks before anything paid is made again.')) return;
    setSaving(true);
    try { setup.set(await api.changeSetup(channel, slug, c)); setMine({}); toast('Changed for this video'); onSaved(); } catch (e) { toast(errText(e), true); } finally { setSaving(false); }
  };
  const again = async () => { try { setup.set(await api.suggestSetup(channel, slug)); } catch (e) { toast(errText(e), true); } };
  const body = () => {
    if (!s || !lib) return <span className="muted">Loading…</span>;
    const now = withChanges(s.choices, mine), n = Object.keys(mine).length, off = saving || !!s.settingUp;
    const template = otherTemplate(s), better = s.fit ? fitChanges(s.fit, now) : [];
    const guests = (s.fit?.guests ?? []).filter((g) => !now.guests?.includes(g.id));
    const name = (id: string) => templates.find((t) => t.id === id)?.title ?? id;
    const set = (k: ChoiceKey, v: string | null) => setMine({...mine, [k]: v});
    const extra = (k: ChoiceKey) => {
      const b = better.find((x) => x.key === k), by = s.from[k];
      return (<>
        {k in mine ? <span className="su-who new">Not saved yet</span> : who(k, by, now[k] !== undefined)}
        {b ? <span className="su-fit"><span><b>{titleOf(lib, k, b.id)}</b> may fit better. {b.why}</span><button className="btn sm" disabled={off} aria-label={`Use ${titleOf(lib, k, b.id)} as the ${CHOICES[k].name.toLowerCase()}`} onClick={() => set(k, b.id)}>Use</button></span> : null}
        {k === 'guests' && guests.length ? <span className="su-fit"><span>{guests.map((g) => <span key={g.id}><b>{titleOf(lib, k, g.id)}</b> could suit a shot. {g.why} </span>)}</span>
          {now.guests?.length ? <button className="btn sm" disabled={off} onClick={() => set('guests', [...now.guests!, ...guests.map((g) => g.id)].join(', '))}>Allow</button> : null}</span> : null}
      </>);
    };
    return (<>
      <p className="muted su-about">What this video is made with. A change here stays in this video. The <a href={href({page: 'settings', section: 'defaults', channel})}>channel's defaults</a> are for new ones.</p>
      <button className="btn su-library" onClick={onLibrary}><Icon name="play" size={14} /> Choose from the library, with previews</button>
      {s.settingUp ? <div className="job running-now" role="status"><span className="dot live" /> <b>Setting up your last change</b></div> : null}
      <section className="job su-fitbox" aria-label="What fits this story">
        <div className="h"><b>What fits this story</b>{s.fitting ? <span className="s"><span className="dot live" /><span className="mono sm">Looking</span></span> : <button className="btn sm ghost" onClick={() => void again()}>Suggest again</button>}</div>
        {!s.fit ? <span className="muted">{s.fitting ? 'Reading the topic next to the templates and styles. About a minute.' : 'Nothing suggested yet.'}</span>
          : template ? <><span><b>{name(template.id)}</b> template. {template.why}</span><div className="row"><button className="btn sm inv" disabled={off} onClick={() => void change({template: template.id})}>Use this template</button><a className="btn sm ghost" href={href({page: 'templates', template: template.id})}>Look at it</a></div></>
          : better.length ? <><span>{better.length === 1 ? 'One choice' : `${better.length} choices`} below could fit better.</span><div className="row"><button className="btn sm inv" disabled={off} onClick={() => setMine({...mine, ...Object.fromEntries(better.map((b) => [b.key, b.id]))})}>Use {better.length === 1 ? 'it' : 'them all'}</button></div></>
          : <span className="muted">The set-up below already fits{s.fit.from === 'story' ? ' the story' : ' the topic'}.</span>}
      </section>
      <div className="decides su-template"><div className="decides-row"><label className="mono sm" htmlFor="su-template">Template</label><div>
        <select id="su-template" className="pill" disabled={off || !!n} value={s.template?.id ?? ''} onChange={(e) => void change({template: e.target.value || null})}>
          <option value="">None</option>
          {s.template && !templates.some((t) => t.id === s.template!.id) ? <option value={s.template.id}>{s.template.title}</option> : null}
          {templates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </select>
        {s.template ? null : <span className="su-who">None: each line below stands on its own</span>}</div></div></div>
      <Decides choices={now} lib={lib} disabled={off} onChange={set} extra={extra} />
      {n ? <div className="su-save"><button className="btn inv" disabled={off} onClick={() => void change({choices: mine})}>Save {n} change{n === 1 ? '' : 's'}</button><button className="btn ghost" disabled={saving} onClick={() => setMine({})}>Cancel</button></div> : null}
    </>);
  };
  return (
    <aside className="lane steppanel setup-panel" aria-label="Set-up of this video">
      <div className="lane-head"><h2>Set-up</h2><button className="round ghost" onClick={onClose} aria-label="Close the set-up"><Icon name="x" size={18} /></button></div>
      {body()}
    </aside>
  );
}

const SEEN = (slug: string) => `vp-studio-fit-${slug}`;
const seenAt = (slug: string) => { try { return localStorage.getItem(SEEN(slug)); } catch { return null; } };
const markSeen = (slug: string, at: string) => { try { localStorage.setItem(SEEN(slug), at); } catch { /* private mode */ } };

/**
 * Whether the library opens by itself: once for a video, when its topic is known and what suits it has been worked out,
 * before a story exists and before the owner changed anything. `hold`: something else has the owner's attention.
 */
export const useLibraryOnce = (slug: string, {s}: SetupState, early: boolean, hold: boolean, open: () => void) => {
  const fit = s?.fit, ready = early && !hold && !!fit && fit.from === 'topic' && !fit.open && !s!.fitting && !Object.values(s!.from).includes('you');
  useEffect(() => { if (!ready || seenAt(slug)) return; markSeen(slug, fit!.at); open(); }, [ready, slug]); // eslint-disable-line react-hooks/exhaustive-deps
};

/** Above the message box: one line when something suits the video better than what it has, or while that is worked out. Closing it keeps it closed until the next suggestion. */
export function FitStrip({slug, setup: {s, lib}, early, onOpen}: {slug: string; setup: SetupState; early: boolean; onOpen: () => void}) {
  const [seen, setSeen] = useState(() => seenAt(slug));
  if (!s || !lib || s.settingUp) return null;
  if (s.fitting) return early && !s.fit ? <div className="fit-strip"><span><span className="dot live" /> Finding the templates, styles and formats that suit this topic.</span><span className="row"><button className="btn sm" onClick={onOpen}>Look through the library</button></span></div> : null;
  if (!s.fit || s.fit.open || seen === s.fit.at || seenAt(slug) === s.fit.at) return null;
  const template = otherTemplate(s), better = fitChanges(s.fit, s.choices);
  if (!template && !better.length) return null;
  const close = () => { markSeen(slug, s.fit!.at); setSeen(s.fit!.at); };
  const first = template ?? better[0];
  return (
    <div className="fit-strip"><span>{template ? 'A template fits this story. ' : `${titleOf(lib, better[0].key, better[0].id)} may fit this story better. `}<span className="muted">{first.why}</span></span>
      <span className="row"><button className="btn sm" onClick={() => { close(); onOpen(); }}>See what fits</button><button className="round ghost sm" aria-label="Hide this suggestion" onClick={close}><Icon name="x" size={16} /></button></span></div>
  );
}
