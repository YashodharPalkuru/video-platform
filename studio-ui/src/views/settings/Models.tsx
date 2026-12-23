/** Which model does which job: the lead, the helpers, the pictures; and whether their work is still as good as before. */
import {useState} from 'react';
import type {Models} from '../../../../src/studio/api-types';
import {CATALOGUE, FIRST_PICK, joinValue, modelsOf, PROVIDERS, splitValue, type Provider} from '../../../../src/agents/catalogue';
import {api} from '../../api';
import {errText} from '../../App';
import {leadNote} from '../../parts/models';
import {QualityCheck} from '../../parts/QualityCheck';
import type {ChannelSection} from './Settings';

export type Job = 'chat' | 'research' | 'story' | 'critic' | 'quick';
export const ROLES: {k: Job; label: string; hint: string}[] = [
  {k: 'chat', label: 'Lead (the chat)', hint: 'The one you talk to. It runs every step. Kept for a video once it starts.'},
  {k: 'research', label: 'Research and facts', hint: 'Web search with sources'},
  {k: 'story', label: 'Story and shots', hint: 'Drafts the 3 options'},
  {k: 'critic', label: 'Second opinion', hint: 'Checks a story or shot list before you see it'},
  {k: 'quick', label: 'Small tasks', hint: 'Video names, channel drafts, talking about an idea'},
];
const SPEED = {deep: 'deepest', balanced: 'balanced', fast: 'fastest'} as const;
export const providerOf = (id: Provider) => PROVIDERS.find((p) => p.id === id)!;
/** The jobs whose model is on this company (quick unset = the lead's). */
export const usedBy = (m: Models, p: Provider) => [
  ...ROLES.filter((r) => splitValue(r.k === 'quick' ? m.quick ?? m.chat : m[r.k]).provider === p).map((r) => r.label),
  ...(m.images === p ? ['Images'] : []),
];

/** Company, then that company's model. `value` is the saved model value; '' = the lead's (quick asks) or nothing picked. */
function ModelPicker({label, value, onPick, sameAsLead, placeholder}: {label: string; value: string; onPick: (v: string) => void; sameAsLead?: boolean; placeholder?: boolean}) {
  const cur = value ? splitValue(value) : undefined;
  const list = cur ? modelsOf(cur.provider) : [];
  const known = cur && list.some((m) => m.id === cur.id);
  return (
    <span className="row picker">
      <select className="pill" aria-label={`${label}: company`} value={cur?.provider ?? ''} onChange={(e) => {
        const p = e.target.value as Provider | '';
        if (!p) { if (sameAsLead) onPick(''); return; }
        onPick(joinValue(p, FIRST_PICK[p]));
      }}>
        {sameAsLead ? <option value="">Same as the lead</option> : placeholder || !cur ? <option value="">Pick…</option> : null}
        {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
      </select>
      {cur ? (
        <select className="pill" aria-label={`${label}: model`} value={cur.id} onChange={(e) => onPick(joinValue(cur.provider, e.target.value))}>
          {list.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          {!known ? <option value={cur.id}>{cur.id}</option> : null}
        </select>
      ) : null}
    </span>
  );
}

export function ModelsSection({channel, s, saveModels}: ChannelSection) {
  // Test: one tiny ask on the job's model (ok, seconds, or why not).
  const [tests, setTests] = useState<Partial<Record<Job, {ok?: boolean; text: string}>>>({});
  const testJob = async (k: Job, value: string) => {
    setTests((t) => ({...t, [k]: {text: 'Testing…'}}));
    try {
      const r = await api.testModel(channel, value);
      setTests((t) => ({...t, [k]: r.ok ? {ok: true, text: `Works · answered in ${r.seconds} s`} : {ok: false, text: r.error ?? 'No answer'}}));
    } catch (e) { setTests((t) => ({...t, [k]: {ok: false, text: errText(e)}})); }
  };
  return (<>
        <section className="panel">
          <h2>Models for each job</h2>
          <p className="muted" style={{margin: 0}}>Pick the company, then its model. You only sign in to the companies your jobs use. A video keeps the lead it started with; new videos use the lead set here.</p>
          <div className="kv">
            <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>One model for everything<span className="muted" style={{fontSize: 12}}>Sets every job below at once</span></span>
            <ModelPicker label="One model for everything" value="" placeholder onPick={(v) => saveModels({chat: v, research: v, story: v, critic: v, quick: undefined})} />
          </div>
          {ROLES.map((r) => {
            const value = r.k === 'quick' ? s.models.quick ?? '' : s.models[r.k];
            const used = value || s.models.chat;
            const prov = splitValue(used).provider;
            const status = s.accounts[prov];
            const notReady = !/^Signed in/.test(status);
            const note = [r.k === 'chat' ? leadNote(used) : '', notReady ? `${providerOf(prov).label} is not ready: ${status}. See Accounts and keys.` : ''].filter(Boolean).join(' ');
            return (
              <div key={r.k} className="kv" style={{alignItems: 'flex-start'}}>
                <span style={{display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0}}>{r.label}<span className="muted" style={{fontSize: 12}}>{r.hint}</span>
                  {note ? <span className={notReady ? 'err-text' : 'muted'} style={{fontSize: 12}}>{note}</span> : null}
                  {tests[r.k] ? <span className={tests[r.k]!.ok === false ? 'err-text' : 'muted'} style={{fontSize: 12}} aria-live="polite">{tests[r.k]!.text}</span> : null}
                </span>
                <span className="row jobpick">
                  <ModelPicker label={r.label} value={value} sameAsLead={r.k === 'quick'} onPick={(v) => saveModels({[r.k]: v || undefined})} />
                  <button className="btn sm ghost" aria-label={`Test ${r.label}`} disabled={tests[r.k]?.ok === undefined && !!tests[r.k]} onClick={() => void testJob(r.k, used)}>Test</button>
                </span>
              </div>
            );
          })}
          <div className="kv">
            <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>Images<span className="muted" style={{fontSize: 12}}>Painted by the company's own image tool, on your plan</span></span>
            <select className="pill" aria-label="Images" value={s.models.images} onChange={(e) => saveModels({images: e.target.value as Models['images']})}>
              <option value="codex">ChatGPT image (Codex)</option><option value="agy">Gemini image (Antigravity)</option>
            </select>
          </div>
        </section>
        {s.models.harness ? <QualityCheck key={channel} channel={channel} lead={s.models.chat} critic={s.models.critic} value={s.models.harness} onSave={(harness) => saveModels({harness})} /> : null}
        <section className="panel">
          <details>
            <summary style={{cursor: 'pointer'}}><h2 style={{display: 'inline'}}>Model details</h2> <span className="muted">· what each model is for, its API price, and which jobs use it</span></summary>
            <table className="t models-t" style={{marginTop: 12}}>
              <thead><tr><th>Model</th><th>Good for</th><th>API price per 1M tokens</th><th>Used by</th></tr></thead>
              <tbody>
                {CATALOGUE.map((m) => {
                  const by = ROLES.filter((r) => { const v = r.k === 'quick' ? s.models.quick ?? s.models.chat : s.models[r.k]; const x = splitValue(v); return x.provider === m.provider && x.id === m.id; }).map((r) => r.label);
                  return (
                    <tr key={`${m.provider}-${m.id}`} className={by.length ? 'sel' : undefined}>
                      <td><span style={{display: 'flex', flexDirection: 'column'}}>{m.label}<span className="muted" style={{fontSize: 12}}>{providerOf(m.provider).label} · {SPEED[m.speed]}</span></span></td>
                      <td>{m.note}</td>
                      <td className="mono" style={{fontSize: 12}}>{m.price ? `$${m.price.input} in · $${m.price.output} out` : m.provider === 'claude' ? 'Claude Code reports it' : 'not published'}</td>
                      <td>{by.join(', ') || <span className="muted">none</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="muted" style={{fontSize: 12}}>API prices are what the same work would cost on an API key; on your plan it is not billed per use. Model lists checked 21 Dec 2026; what your plan offers can differ, and Test tells you.</p>
          </details>
        </section>
  </>);
}
