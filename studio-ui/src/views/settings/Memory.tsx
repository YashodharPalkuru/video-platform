/** What the leads learned and what they ask for; and where the harness keeps it. */
import {useState} from 'react';
import type {HarnessSettings} from '../../../../src/studio/api-types';
import {InboxPanel} from '../../parts/Inbox';
import type {ChannelSection} from './Settings';

export const MemorySection = ({channel, s, saveModels}: ChannelSection) => (<>
  <InboxPanel channel={channel} />
  {s.models.harness ? <HarnessPanel value={s.models.harness} onSave={(harness) => saveModels({harness})} /> : null}
</>);

/** Where the harness keeps the channel's lessons, requests and jobs. The harness itself is always on: nothing to switch. */
function HarnessPanel({value, onSave}: {value: HarnessSettings; onSave: (h: HarnessSettings) => void}) {
  const store = value.store;
  const [table, setTable] = useState(store.startsWith('dynamo:') ? store.slice(7) : '');
  return (
    <details className="panel"><summary><h2>Where this is kept</h2></summary>
      <div className="kv">
        <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>Storage<span className="muted" style={{fontSize: 12}}>Lessons, approvals and jobs. Cloud = a DynamoDB table (table or table@region); needs AWS sign-in on this computer</span></span>
        <span className="row" style={{gap: 8}}>
          <select className="pill" aria-label="Harness storage" value={store === 'local' && !table ? 'local' : 'cloud'}
            onChange={(e) => { if (e.target.value === 'local') { setTable(''); if (store !== 'local') onSave({...value, store: 'local'}); } else if (table.trim()) onSave({...value, store: `dynamo:${table.trim()}`}); else setTable(' '); }}>
            <option value="local">This computer (files)</option><option value="cloud">Cloud (DynamoDB)</option>
          </select>
          {store !== 'local' || table ? <input className="input" style={{width: 200}} aria-label="DynamoDB table" placeholder="studio-harness@ap-south-1" value={table.trim()}
            onChange={(e) => setTable(e.target.value)} onBlur={() => { if (table.trim() && `dynamo:${table.trim()}` !== store) onSave({...value, store: `dynamo:${table.trim()}`}); }} /> : null}
        </span>
      </div>
    </details>
  );
}
