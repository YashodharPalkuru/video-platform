/** Channel tools (module panels such as costs and the render queue), shown at the foot of YouTube > Dashboard. */
import {useEffect, useState} from 'react';
import type {PanelRef, ToolJob} from '../../../src/studio/api-types';
import {api} from '../api';
import {Panel} from '../parts/Panel';

export function ChannelTools({channel}: {channel: string}) {
  const [panels, setPanels] = useState<{panels: PanelRef[]; jobs: ToolJob[]} | null>(null);
  const [tab, setTab] = useState<string | null>(null);
  const load = () => api.panels(channel).then(setPanels, () => setPanels(null));
  useEffect(() => { void load(); }, [channel]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!panels?.panels?.length) return null;
  const p = panels.panels.find((x) => `${x.ext}/${x.id}` === tab) ?? panels.panels[0];
  return (
    <details className="panel">
      <summary><h2 style={{display: 'inline'}}>Channel tools</h2></summary>
      <div className="tabs" role="tablist">{panels.panels.map((x) => { const k = `${x.ext}/${x.id}`;
        return <button key={k} role="tab" className="mono" aria-selected={k === `${p.ext}/${p.id}`} onClick={() => setTab(k)}>{x.title}</button>; })}</div>
      <Panel key={`${p.ext}/${p.id}`} channel={channel} p={p} onRan={() => void load()} />
      {panels.jobs.length ? <div className="group"><span className="mono sm">Recent channel jobs</span>{panels.jobs.slice(0, 5).map((j) => (
        <div key={j.id} className="job"><div className="h"><b>{j.label}</b><span className="mono sm">{j.status}</span></div>{j.log.length ? <pre>{j.log.slice(-3).join('\n')}</pre> : null}</div>))}</div> : null}
    </details>
  );
}
