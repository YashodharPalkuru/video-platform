/** The Media step's downloads: one card per shot with the picked file, its source and licence, and the scenes using it. */
import {useState} from 'react';
import {Chip, Text} from '../ui';
import {api} from '../api';
import type {VideoCtx} from './VideoPage';

const TONE: Record<string, string> = {ok: 'success', credit: 'success', pause: 'attention', block: 'danger', unrecorded: 'danger', missing: 'danger', invalid: 'danger'};

export function ShotsView({ctx}: {ctx: VideoCtx}) {
  const shots = ctx.video.shots ?? [];
  const kinds = [...new Set(shots.map((s) => s.kind))];
  const [only, setOnly] = useState<string | null>(null);
  const rows = shots.filter((s) => !only || s.kind === only);
  const found = shots.filter((s) => s.file).length;
  const [busy, setBusy] = useState<string | null>(null);
  const use = async (scene: string, file: string) => {
    setBusy(`${scene}:${file}`);
    try { await api.swapShot(ctx.channel, ctx.slug, scene, file); ctx.refresh(); } finally { setBusy(null); }
  };
  return (
    <div className="st-stack">
      <div className="st-row st-wrap">
        <Chip label={`All ${shots.length}`} selected={!only} onClick={() => setOnly(null)} />
        {kinds.map((k) => <Chip key={k} label={`${k} ${shots.filter((s) => s.kind === k).length}`} selected={only === k} onClick={() => setOnly(k)} />)}
        <span className="st-grow" />
        <Text variant="body-s" tone="secondary">{found} of {shots.length} shots found · files in <code>{ctx.video.shots?.find((s) => s.file)?.file?.split('/').slice(0, -1).join('/') ?? 'the media folder'}</code></Text>
      </div>
      <div className="st-shots">
        {rows.map((s, i) => (
          <figure key={`${s.scene}-${i}`} className="st-shot">
            {s.file
              ? <a href={api.file(ctx.channel, s.file)} target="_blank" rel="noreferrer"><img src={api.file(ctx.channel, s.file)} alt={s.need} loading="lazy" className={s.kind === 'cutout' ? 'st-shot-cutout' : undefined} /></a>
              : <div className="st-shot-empty">Not found{s.note ? `: ${s.note}` : ''}</div>}
            <figcaption>
              <div className="st-row st-wrap">
                <button className="st-linkish" onClick={() => ctx.open('scenes', s.scene)}>{s.scene}</button>
                <Text as="span" variant="body-s" tone="secondary">{s.kind}</Text>
                {s.status && <span className={`st-shot-status st-tone-${TONE[s.status] ?? 'secondary'}`}>{s.licence ?? s.status}</span>}
              </div>
              <Text variant="body-s">{s.need}</Text>
              {(s.title || s.provider) && <Text variant="body-s" tone="secondary">{s.sourceUrl ? <a href={s.sourceUrl} target="_blank" rel="noreferrer" className="st-src">{s.provider}</a> : s.provider}{s.title ? ` · ${s.title}` : ''}</Text>}
              <Text variant="body-s" tone="secondary">{s.usedBy.length ? `In the storyboard: ${s.usedBy.join(', ')}` : 'Not in the storyboard yet'}</Text>
              {s.fit && <Text variant="body-s" tone="secondary">Fit: {s.fit}</Text>}
              {(s.options?.length ?? 0) > 1 && (
                <div className="st-shot-options">
                  {s.options!.map((o) => (
                    <div key={o.file} className={`st-shot-option${o.pick ? ' st-shot-option-pick' : ''}`} title={o.why ?? o.file}>
                      <img src={api.file(ctx.channel, o.path)} alt={o.file} loading="lazy" />
                      <span className="st-shot-score">{o.score != null ? `${o.score}/10` : 'not checked'}</span>
                      {o.pick ? <span className="st-shot-score">in use</span>
                        : <button className="st-linkish" disabled={busy === `${s.scene}:${o.file}`} onClick={() => use(s.scene, o.file)}>Use this</button>}
                    </div>
                  ))}
                </div>
              )}
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
