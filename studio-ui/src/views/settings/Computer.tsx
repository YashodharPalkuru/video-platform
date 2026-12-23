/** This computer: free space and where finished renders go, then what the studio needs installed. */
import {useEffect, useState} from 'react';
import type {SetupInfo} from '../../../../src/studio/api-types';
import {api} from '../../api';
import {errText, useStudio} from '../../App';
import {Storage} from '../../parts/Storage';

export function ComputerSection() {
  const {toast} = useStudio();
  const [setup, setSetup] = useState<SetupInfo | null>(null);
  useEffect(() => { api.setup().then(setSetup, () => {}); }, []);
  const missing = setup?.checks.filter((c) => !c.ok && c.id !== 'claude-login') ?? [];
  return (<>
      <Storage />
      <section className="panel">
        <h2>What is installed</h2>
        {!setup ? <span className="muted">Checking…</span> : missing.length === 0 ? <span className="muted">Everything the studio needs is installed.</span> : null}
        {setup?.checks.filter((c) => c.id !== 'claude-login').map((c) => (
          <div key={c.id} className="check">
            <span className={`dot${c.ok ? '' : c.required ? ' red' : ''}`} style={{marginTop: 7}} />
            <span style={{display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0}}>
              <span>{c.label}{c.detail ? <span className="muted"> · {c.detail}</span> : null}</span>
              {!c.ok && c.fix ? <span className="muted" style={{fontSize: 13}}>{c.fix.replace(/:\s*$/, '')}{c.command ? <>: <code>{c.command}</code></> : null}</span> : null}
            </span>
          </div>
        ))}
        {setup ? <span className="mono sm" style={{overflowWrap: 'anywhere'}}>video-platform {setup.platformVersion} · {setup.workspace}</span> : null}
        <div><button className="btn sm" onClick={() => api.setup(true).then(setSetup, (e) => toast(errText(e), true))}>Check again</button></div>
      </section>
  </>);
}
