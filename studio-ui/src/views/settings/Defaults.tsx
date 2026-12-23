/** What a new video of this channel starts with. Empty = the platform's own default; any video can still change it. */
import {useEffect, useState} from 'react';
import type {TemplateSummary} from '../../../../src/studio/api-types';
import {CHOICES, NO_MUSIC, type ChoiceKey, type Choices} from '../../../../src/templates/choices';
import {channelChoices, PLATFORM_DEFAULTS, type ChannelDefaults} from '../../../../src/templates/defaults';
import {api} from '../../api';
import {Decides, useLibrary, withChanges} from '../../parts/Decides';
import {href} from '../../route';
import type {ChannelSection} from './Settings';

export function DefaultsSection({channel, s, saveModels}: ChannelSection) {
  const lib = useLibrary(channel);
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  useEffect(() => { api.templates().then((r) => setTemplates(r.templates), () => setTemplates([])); }, []);
  const m = s.models, own = channelChoices({style: m.style ?? undefined, voice: m.voice, defaults: m.defaults ?? undefined});
  const template = templates.find((t) => t.id === m.defaults?.template);
  const title = (k: ChoiceKey, c: Choices) => (lib && c[k] !== undefined ? (CHOICES[k].title as (v: unknown, l: typeof lib) => string)(c[k], lib) : undefined);
  const saveDefaults = (d: ChannelDefaults) => { const left = Object.fromEntries(Object.entries(d).filter(([, v]) => v)); saveModels({defaults: Object.keys(left).length ? left : null}); };
  const change = (k: ChoiceKey, v: string | null) => {
    if (k === 'voice') return saveModels({voice: withChanges({}, {voice: v}).voice});
    if (k === 'style' || k === 'guests') {
      const main = k === 'style' ? v ?? undefined : m.style?.main, picked = k === 'guests' ? withChanges({}, {guests: v}).guests ?? [] : m.style?.guests ?? [];
      const guests = picked.filter((g) => g !== main);
      return saveModels({style: main || guests.length ? {...(main ? {main} : {}), guests} : null});
    }
    saveDefaults({...m.defaults, [k]: v ?? undefined});
  };
  const from = (k: ChoiceKey) => { const t = title(k, PLATFORM_DEFAULTS); return t ? `Platform default (${t})` : undefined; };
  return (
    <section className="panel">
      <h2>Video defaults</h2>
      <p className="muted" style={{margin: 0}}>What every new video starts with. Inside the video the studio suggests what fits its story better, and you can change any line there.</p>
      {!lib ? <span className="muted">Loading…</span> : (<>
        <div className="decides wide su-template"><div className="decides-row"><label className="mono sm" htmlFor="def-template">Template</label><div>
          <select id="def-template" className="pill" value={m.defaults?.template ?? ''} onChange={(e) => saveDefaults({...m.defaults, template: e.target.value || undefined})}>
            <option value="">None</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
          <span className="muted">{template ? <>It decides first. The lines below fill in what it leaves open. <a href={href({page: 'templates', template: template.id})}>Look at it</a></> : 'A template sets several of these lines together'}</span></div></div></div>
        <Decides choices={own} lib={lib} wide onChange={change}
          empty={{format: from('format'), style: from('style'), host: from('host'), plan: 'None', music: 'Platform default (the lead finds a track)'}}
          extra={(k) => { const t = template && title(k, template.choices); return t && t !== title(k, own) ? <span className="su-who">The template sets {k === 'music' && template!.choices.music !== NO_MUSIC ? 'its own music' : t}</span> : null; }} />
      </>)}
    </section>
  );
}
