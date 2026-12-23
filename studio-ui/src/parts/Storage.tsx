/** Settings › This computer: where finished videos' renders go (a drive), and each video's share of this computer's disk.
 *  Archive moves what can be made again (checked copies); music and voice stay here and get a copy there. */
import {useCallback, useEffect, useState} from 'react';
import type {StorageInfo} from '../../../src/studio/api-types';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {href} from '../route';

const size = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : b > 0 ? '< 1 MB' : '0');
const DIR = 'Studio Archive';

export function Storage() {
  const {toast, ws} = useStudio();
  const [st, setSt] = useState<StorageInfo | null>(null);
  const [dir, setDir] = useState('');
  const load = useCallback(() => api.storage().then((x) => { setSt(x); setDir((d) => d || x.archive?.dir || (x.drives[0] ? `${x.drives[0].path}/${DIR}` : '')); }, (e) => toast(errText(e), true)), [toast]);
  useEffect(() => { void load(); }, [load]);
  // while an archive runs, keep the sizes current
  useEffect(() => { if (!st?.videos.some((v) => v.job)) return; const t = setInterval(load, 5000); return () => clearInterval(t); }, [st, load]);
  const remote = !!ws?.client?.remote;
  const save = async (d: string | null, auto?: boolean) => { try { setSt(await api.setStorage(d, auto)); toast(d ? 'Saved' : 'Archive place removed'); } catch (e) { toast(errText(e), true); } };
  const act = async (channel: string, slug: string, restore: boolean, title: string) => {
    if (!restore && !confirm(`Move the renders of "${title}" to the drive? Music and voice stay here. Every file is checked before it is removed from this computer.`)) return;
    try { await api.archive(channel, slug, restore); toast(restore ? 'Bringing it back: see the video\'s Running for you' : 'Archiving: see the video\'s Running for you'); void load(); } catch (e) { toast(errText(e), true); }
  };
  const big = (st?.videos ?? []).filter((v) => v.job || v.archived || v.here > 50e6);
  const a = st?.archive;
  const total = st?.videos.reduce((n, v) => n + v.here, 0) ?? 0;
  return (
    <section className="panel">
      <h2>Storage</h2>
      <p className="muted" style={{margin: 0}}>Finished videos' renders are big and can be made again, so they can live on a drive. Archive moves them there (each file checked first) and leaves a note; music and voice stay on this computer and get a copy on the drive. Bring back copies them home again.</p>
      {!st ? <span className="muted">Measuring…</span> : (<>
        {st.here ? <Meter label="This computer" space={st.here} studio={total} /> : null}
        {a?.present && a.space && !(st.here && a.space.size === st.here.size && a.space.free === st.here.free) ? <Meter label="Archive drive" space={a.space} /> : null}
        <div className="kv" style={{alignItems: 'flex-start'}}>
          <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>Archive to{a ? <span className="muted" style={{fontSize: 12}}>{a.present ? `${size(a.space?.free ?? 0)} free there` : 'Not plugged in: archiving waits for it'}</span> : null}</span>
          <span style={{display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-end', minWidth: 0, flex: 1}}>
            {st.drives.length ? <span className="row" style={{gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end'}}>{st.drives.map((d) => <button key={d.path} className="btn sm ghost" disabled={remote} onClick={() => setDir(`${d.path}/${DIR}`)}>{d.name} · {size(d.free)} free</button>)}</span> : <span className="muted" style={{fontSize: 13}}>No drive plugged in. Any folder works too.</span>}
            <span className="row" style={{gap: 6, width: '100%', justifyContent: 'flex-end'}}>
              <input className="input" aria-label="Archive folder" style={{flex: 1, maxWidth: 420}} value={dir} disabled={remote} placeholder="/Volumes/My Drive/Studio Archive" onChange={(e) => setDir(e.target.value)} />
              <button className="btn sm inv" disabled={remote || !dir.trim() || dir === a?.dir} onClick={() => void save(dir.trim(), a?.auto)}>{a ? 'Change' : 'Use this'}</button>
            </span>
          </span>
        </div>
        {a ? (
          <label className="kv" style={{cursor: remote ? 'default' : 'pointer'}}>
            <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>Archive published videos by themselves<span className="muted" style={{fontSize: 12}}>Checked every 15 minutes while the drive is plugged in, one video at a time.</span></span>
            <input type="checkbox" checked={!!a.auto} disabled={remote} onChange={(e) => void save(a.dir, e.target.checked)} />
          </label>
        ) : null}
        <div className="recent" style={{paddingTop: 4}}>
          {big.map((v) => (
            <div key={`${v.channel}/${v.slug}`} className="kv" style={{padding: '10px 0', borderBottom: '1px solid var(--line)'}}>
              <span style={{display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0}}>
                <a href={href({channel: v.channel, slug: v.slug})}>{v.title}</a>
                <span className="muted" style={{fontSize: 12}}>{v.channelName}{v.published ? ' · published' : ''}{v.archived ? ` · on the drive since ${new Date(v.archived.at).toLocaleDateString()} (${size(v.archived.bytes)})` : ''}{v.here ? ` · ${size(v.here)} here` : ''}</span>
              </span>
              {v.job ? <span className="muted"><span className="dot live" /> {v.job}…</span>
                : v.archived && !v.here ? <button className="btn sm" disabled={remote} onClick={() => void act(v.channel, v.slug, true, v.title)}>Bring back</button>
                : v.here > 50e6 ? <button className="btn sm" disabled={remote || !a?.present || v.busy} title={v.busy ? 'Claude is working on it' : !a ? 'Pick where archives go first' : undefined} onClick={() => void act(v.channel, v.slug, false, v.title)}>Archive {size(v.here)}</button>
                : null}
            </div>
          ))}
          {big.length < st.videos.length ? <p className="muted" style={{margin: '10px 0 0', fontSize: 13}}>{big.length ? `The other ${st.videos.length - big.length} videos have` : 'No video has'} {big.length ? 'nothing' : 'anything'} big here.</p> : null}
        </div>
      </>)}
    </section>
  );
}

/** Used and free space as one bar; on this computer, the part that is the studio's movable renders is shown in red. */
function Meter({label, space, studio}: {label: string; space: {free: number; size: number}; studio?: number}) {
  const used = space.size - space.free;
  const pct = (n: number) => `${Math.max(0, Math.min(100, (n / space.size) * 100))}%`;
  const low = space.free < 10e9;
  return (
    <div className="meter">
      <div className="meter-top"><span>{label}</span><span className={low ? 'meter-low' : 'muted'}>{size(space.free)} free of {size(space.size)}{low ? ' · low' : ''}</span></div>
      <div className="meter-bar" role="img" aria-label={`${label}: ${size(used)} used, ${size(space.free)} free`}>
        <span className="meter-used" style={{width: pct(used - (studio ?? 0))}} />
        {studio ? <span className="meter-studio" style={{width: pct(studio)}} /> : null}
      </div>
      {studio ? <span className="muted" style={{fontSize: 12}}><span className="meter-key" /> Renders that can move to the drive: {size(studio)}. A full 1080p render of a 6-minute video takes about 8 GB; the studio checks before each render and stops it from starting if it won't fit.</span> : null}
    </div>
  );
}
