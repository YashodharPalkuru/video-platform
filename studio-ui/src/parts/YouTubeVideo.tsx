/**
 * One video on YouTube, managed from its page: release time and visibility, title / description / tags and the
 * settings YouTube asks for, chapters (Claude drafts them from the timed script), thumbnail, subtitles, translated
 * titles, dubbed audio files, and the short list of things only YouTube Studio can do.
 */
import {useEffect, useState} from 'react';
import {api, type Quota, type YtVideoTab, type VideoEdits} from '../api';
import {errText, useStudio} from '../App';
import {Icon} from '../icons';
import {QuotaLine, StateBadge, TodoPanel, fromLocal, toLocal} from '../views/YouTube';
import {href} from '../route';

/** The small card in the video's side column. */
export function YouTubeCard({channel, slug, onOpen}: {channel: string; slug: string; onOpen: () => void}) {
  const [t, setT] = useState<YtVideoTab | null>(null);
  useEffect(() => { api.yt.video(channel, slug).then(setT, () => setT(null)); }, [channel, slug]);
  const u = t?.uploads[0];
  if (!u) return null;
  const open = u.todo.filter((x) => !x.done).length;
  return (
    <div className="job">
      <div className="h"><b>On YouTube</b><StateBadge privacy={u.state.privacy} publishAt={u.state.publishAt} stale={u.state.stale} /></div>
      {u.live ? <span className="muted" style={{fontSize: 12}}>{u.live.stats.views ?? 0} views · {u.live.stats.likes ?? 0} likes · {u.live.stats.comments ?? 0} comments</span> : null}
      {open ? <span className="muted" style={{fontSize: 12}}>{open} thing{open === 1 ? '' : 's'} to do in YouTube Studio</span> : null}
      <div className="row" style={{gap: 8, flexWrap: 'wrap'}}>
        <button className="btn sm inv" onClick={onOpen}>Manage on YouTube</button>
        <a className="btn sm ghost" href={href({page: 'youtube', channel, slug: 'releases'})}>Releases</a>
      </div>
    </div>
  );
}

const KEYS = ['title', 'description', 'tags', 'categoryId', 'madeForKids', 'synthetic', 'paid', 'license', 'embeddable'] as const;

/** The full manager, in a side sheet. */
export function YouTubeSheet({channel, slug, onClose}: {channel: string; slug: string; onClose: () => void}) {
  const {toast} = useStudio();
  const [t, setT] = useState<YtVideoTab | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [lang, setLang] = useState<string | undefined>();
  const [q, setQ] = useState<Quota | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [f, setF] = useState<Required<Pick<VideoEdits, (typeof KEYS)[number]>> & {tagsText: string} | null>(null);
  const [when, setWhen] = useState('');
  const [thumb, setThumb] = useState('');
  const [tr, setTr] = useState<Record<string, {title: string; description: string}>>({});
  const load = () => api.yt.video(channel, slug).then((x) => { setT(x); setQ(x.quota); setErr(x.error ?? null); }, (e) => setErr(errText(e)));
  useEffect(() => { void load(); }, [channel, slug]);
  const u = t?.uploads.find((x) => x.lang === lang) ?? t?.uploads[0];
  useEffect(() => {
    const l = u?.live; if (!l) return;
    setF({title: l.title, description: l.description, tags: l.tags, tagsText: l.tags.join(', '), categoryId: l.categoryId, madeForKids: l.madeForKids, synthetic: l.synthetic, paid: l.paid, license: l.license, embeddable: l.embeddable});
    setWhen(toLocal(l.privacy === 'private' ? l.publishAt : undefined));
  }, [u?.videoId, u?.live?.title, u?.live?.publishAt]);
  useEffect(() => { if (t) setTr(Object.fromEntries(t.languages.filter((x) => !x.base).map((x) => [x.lang, {title: x.title ?? '', description: x.description ?? ''}]))); if (t?.thumbnails[0] && !thumb) setThumb(t.thumbnails[0]); }, [t]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);

  const go = async (id: string, fn: () => Promise<unknown>, msg: string) => {
    setBusy(id);
    try { await fn(); toast(msg); await load(); } catch (e) { toast(errText(e), true); } finally { setBusy(null); }
  };
  const save = (edits: VideoEdits, msg: string) => go('save', () => api.yt.save(channel, slug, edits, u?.lang), msg);
  const live = u?.live;

  return (
    <div className="sheet-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Manage on YouTube">
        <div className="row" style={{justifyContent: 'space-between', alignItems: 'center'}}>
          <h2 style={{margin: 0}}>Manage on YouTube</h2>
          <button className="btn sm ghost" onClick={onClose} aria-label="Close">Close</button>
        </div>
        {err ? <p className="failed">{err}</p> : null}
        {!t ? <div className="empty">Loading…</div> : !u ? <p className="muted">This video is not on YouTube yet. Upload it from the Publish card in the chat.</p> : (<>
          <div className="row" style={{gap: 10, flexWrap: 'wrap', alignItems: 'center'}}>
            {t.uploads.length > 1 ? <select className="pill" value={u.lang} onChange={(e) => setLang(e.target.value)} aria-label="Which upload">{t.uploads.map((x) => <option key={x.lang} value={x.lang}>{x.lang} upload</option>)}</select> : null}
            <StateBadge privacy={u.state.privacy} publishAt={u.state.publishAt} stale={u.state.stale} />
            <a className="btn sm ghost" href={u.studio} target="_blank" rel="noreferrer">YouTube Studio <Icon name="ext" size={13} /></a>
            <a className="btn sm ghost" href={`https://youtu.be/${u.videoId}`} target="_blank" rel="noreferrer">Watch <Icon name="ext" size={13} /></a>
          </div>
          <QuotaLine q={q} />

          <section className="group" style={{gap: 10}}>
            <h3 className="mono sm">Release</h3>
            {live?.privacy === 'public' ? (
              <div className="row" style={{gap: 8, flexWrap: 'wrap'}}>
                <span className="muted" style={{fontSize: 13}}>Public since {live.publishedAt ? new Date(live.publishedAt).toLocaleString() : 'upload'}.</span>
                <button className="btn sm" disabled={!!busy} onClick={() => { if (confirm('Make it unlisted? Only people with the link can watch.')) void save({privacy: 'unlisted'}, 'Unlisted'); }}>Unlist</button>
                <button className="btn sm" disabled={!!busy} onClick={() => { if (confirm('Make it private? Nobody but you can watch.')) void save({privacy: 'private'}, 'Private'); }}>Make private</button>
              </div>
            ) : (<>
              <span className="muted" style={{fontSize: 13}}>Pick a time and YouTube makes it public by itself. Times are in this device's time zone.</span>
              <div className="row" style={{gap: 8, flexWrap: 'wrap', alignItems: 'center'}}>
                <input type="datetime-local" className="input" style={{width: 'auto'}} value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Release time" />
                <button className="btn sm inv" disabled={!!busy || !when} onClick={() => void save({publishAt: fromLocal(when)}, 'Release time set')}>{live?.publishAt ? 'Change time' : 'Schedule'}</button>
                {live?.publishAt ? <button className="btn sm" disabled={!!busy} onClick={() => void save({publishAt: null}, 'Schedule cancelled: still private')}>Cancel schedule</button> : null}
                <button className="btn sm" disabled={!!busy} onClick={() => { if (confirm('Make it public now? Everyone can see it right away.')) void save({privacy: 'public'}, 'Public now'); }}>Go public now</button>
                {live?.privacy === 'private' ? <button className="btn sm ghost" disabled={!!busy} onClick={() => void save({privacy: 'unlisted'}, 'Unlisted')}>Unlisted</button> : null}
              </div>
            </>)}
          </section>

          {f ? (
            <section className="group" style={{gap: 10}}>
              <h3 className="mono sm">Details</h3>
              {u.differences?.length ? <span className="muted" style={{fontSize: 12}}>The studio's pack differs from YouTube in: {u.differences.map((d) => d.field).join(', ')}. <button className="btn sm ghost" onClick={() => t.pack && setF({...f, title: t.pack.title, description: t.pack.description, tags: t.pack.tags, tagsText: t.pack.tags.join(', ')})}>Use the pack's</button></span> : null}
              <div className="field"><label className="mono sm" htmlFor="yt-t">Title · {f.title.length}/100</label><input id="yt-t" className="input" maxLength={100} value={f.title} onChange={(e) => setF({...f, title: e.target.value})} /></div>
              <div className="field">
                <label className="mono sm" htmlFor="yt-d">Description · {new TextEncoder().encode(f.description).length}/5000 bytes</label>
                <textarea id="yt-d" className="input" style={{minHeight: 220}} value={f.description} onChange={(e) => setF({...f, description: e.target.value})} />
                <button className="btn sm" style={{alignSelf: 'flex-start'}} disabled={!!busy} onClick={() => void (async () => {
                  setBusy('chapters');
                  try { const r = await api.yt.chapters(channel, slug); setF((x) => (x ? {...x, description: r.description} : x)); toast(`${r.chapters.length} chapters written into the description: check them, then Save`); }
                  catch (e) { toast(errText(e), true); } finally { setBusy(null); }
                })()}>{busy === 'chapters' ? 'Claude is writing chapters…' : 'Write chapters with Claude'}</button>
              </div>
              <div className="field"><label className="mono sm" htmlFor="yt-g">Tags, comma separated</label><input id="yt-g" className="input" value={f.tagsText} onChange={(e) => setF({...f, tagsText: e.target.value, tags: e.target.value.split(',').map((x) => x.trim()).filter(Boolean)})} /></div>
              <div className="row" style={{gap: 10, flexWrap: 'wrap'}}>
                <select className="pill" value={f.categoryId} onChange={(e) => setF({...f, categoryId: e.target.value})} aria-label="Category">{t.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                <select className="pill" value={f.license} onChange={(e) => setF({...f, license: e.target.value as 'youtube'})} aria-label="Licence"><option value="youtube">Standard YouTube licence</option><option value="creativeCommon">Creative Commons</option></select>
              </div>
              {([['madeForKids', 'Made for kids'], ['synthetic', 'Altered or synthetic content (realistic AI: a real person, place or event)'], ['paid', 'Includes paid promotion'], ['embeddable', 'Allow embedding']] as const).map(([k, l]) => (
                <label key={k} className="row" style={{gap: 8, fontSize: 14, alignItems: 'center'}}><input type="checkbox" checked={f[k]} onChange={(e) => setF({...f, [k]: e.target.checked})} />{l}</label>
              ))}
              <button className="btn sm inv" style={{alignSelf: 'flex-start'}} disabled={!!busy} onClick={() => {
                const edits: VideoEdits = {};
                for (const k of KEYS) if (JSON.stringify(f[k]) !== JSON.stringify((live as any)?.[k])) (edits as any)[k] = f[k];
                if (!Object.keys(edits).length) return toast('Nothing changed');
                void save(edits, 'Saved to YouTube (and the studio pack)');
              }}>{busy === 'save' ? 'Saving…' : 'Save to YouTube'}</button>
            </section>
          ) : null}

          <section className="group" style={{gap: 10}}>
            <h3 className="mono sm">Thumbnail</h3>
            {t.thumbnails.length ? (
              <div className="row" style={{gap: 8, flexWrap: 'wrap', alignItems: 'center'}}>
                <select className="pill" value={thumb} onChange={(e) => setThumb(e.target.value)} aria-label="Thumbnail file">{t.thumbnails.map((x) => <option key={x} value={x}>{x.split('/').pop()}</option>)}</select>
                {thumb ? <img src={api.file(channel, thumb)} alt="" width={120} style={{borderRadius: 6}} /> : null}
                <button className="btn sm" disabled={!!busy || !thumb} onClick={() => void go('thumb', () => api.yt.thumbnail(channel, slug, thumb.replace(/^.*?\/publish\//, 'publish/'), u.lang), 'Thumbnail changed')}>Set on YouTube</button>
              </div>
            ) : <span className="muted" style={{fontSize: 13}}>No thumbnail file in the video's publish folder.</span>}
            {u.thumbnailSet ? <span className="muted" style={{fontSize: 12}}>Last set {new Date(u.thumbnailSet).toLocaleString()}.</span> : null}
          </section>

          <section className="group" style={{gap: 10}}>
            <h3 className="mono sm">Languages</h3>
            <div className="row" style={{gap: 8, flexWrap: 'wrap', alignItems: 'center'}}>
              <button className="btn sm" disabled={!!busy || !t.languages.some((x) => x.subtitles)} onClick={() => void go('subs', async () => { const r = await api.yt.captions(channel, slug); if (r.failed?.length) throw new Error(`${r.failed[0].lang}: ${r.failed[0].error}`); }, 'Subtitles up to date')}>Send subtitles (all languages)</button>
              <span className="muted" style={{fontSize: 12}}>On YouTube: {Object.keys(u.captions).join(', ') || 'none'} · 400 quota units each</span>
            </div>
            {t.languages.filter((x) => !x.base).map((x) => (
              <div key={x.lang} className="job" style={{gap: 8}}>
                <div className="h"><b>{x.lang}</b><span className="mono sm">{u.localized[x.lang] ? 'title on YouTube' : 'title not sent'}{x.subtitles ? ' · subtitles ready' : ''}</span></div>
                <input className="input" maxLength={100} placeholder={`Title in ${x.lang}`} value={tr[x.lang]?.title ?? ''} onChange={(e) => setTr({...tr, [x.lang]: {...tr[x.lang], title: e.target.value}})} aria-label={`Title in ${x.lang}`} />
                <textarea className="input" placeholder={`Description in ${x.lang}`} value={tr[x.lang]?.description ?? ''} onChange={(e) => setTr({...tr, [x.lang]: {...tr[x.lang], description: e.target.value}})} aria-label={`Description in ${x.lang}`} />
                <div className="row" style={{gap: 8, flexWrap: 'wrap'}}>
                  <button className="btn sm" disabled={!!busy} onClick={() => void (async () => {
                    setBusy(`tr-${x.lang}`);
                    try { const r = await api.yt.draftTranslation(channel, slug, x.lang); setTr((m) => ({...m, [x.lang]: r})); toast('Claude translated it: read, edit, then Save'); }
                    catch (e) { toast(errText(e), true); } finally { setBusy(null); }
                  })()}>{busy === `tr-${x.lang}` ? 'Translating…' : 'Translate with Claude'}</button>
                  <button className="btn sm" disabled={!!busy || !tr[x.lang]?.title?.trim()} onClick={() => void go(`trs-${x.lang}`, () => api.yt.translation(channel, slug, x.lang, tr[x.lang].title, tr[x.lang].description), 'Saved in the studio')}>Save</button>
                  {x.render ? <button className="btn sm ghost" disabled={!!busy} onClick={() => void go(`dub-${x.lang}`, () => api.yt.dub(channel, slug, x.lang), `Exporting the ${x.lang} audio: it shows here when done`)}>Export {x.lang} audio track</button> : null}
                  {x.dub ? <a className="btn sm ghost" href={api.file(channel, x.dub)} download>Download {x.lang} audio</a> : null}
                </div>
              </div>
            ))}
            {t.languages.some((x) => !x.base) ? <button className="btn sm inv" style={{alignSelf: 'flex-start'}} disabled={!!busy} onClick={() => void go('loc', () => api.yt.sendTranslations(channel, slug), 'Translated titles sent to YouTube')}>Send translated titles to YouTube</button>
              : <span className="muted" style={{fontSize: 13}}>Only one language in channel.yaml.</span>}
          </section>

          <TodoPanel items={u.todo} onTick={(id, done) => void go('todo', () => api.yt.todo(channel, slug, id, done, u.lang), done ? 'Ticked' : 'Unticked')} />
        </>)}
      </div>
    </div>
  );
}
