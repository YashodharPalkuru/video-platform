/**
 * Settings, one page: what belongs to the channel you are on, then what belongs to the whole studio. A section = one entry
 * in SECTIONS and its file here; each has its own address (#/_settings/<section>/<channel>).
 */
import {useCallback, useEffect, useRef, useState, type ComponentType} from 'react';
import type {ChannelSettings, Models} from '../../../../src/studio/api-types';
import {api} from '../../api';
import {errText, useStudio} from '../../App';
import {PageHead} from '../../parts/Page';
import {go, href} from '../../route';
import {AccountsSection} from './Accounts';
import {ComputerSection} from './Computer';
import {DefaultsSection} from './Defaults';
import {DevicesSection} from './Devices';
import {InstructionsSection} from './Instructions';
import {LimitsSection} from './Limits';
import {MemorySection} from './Memory';
import {ModelsSection} from './Models';
import {ProfileSection} from './Profile';

export type ChannelSection = {channel: string; name: string; s: ChannelSettings; setS: (s: ChannelSettings) => void; reload: () => void; saveModels: (change: Partial<Models>) => void};
/** A studio section also opens before there is a channel. */
export type StudioSection = Omit<ChannelSection, 'channel' | 's'> & {channel?: string; s: ChannelSettings | null};
type Section = {id: string; name: string} & ({of: 'channel'; View: ComponentType<ChannelSection>} | {of: 'studio'; View: ComponentType<StudioSection>});
const SECTIONS: Section[] = [
  {id: 'profile', name: 'Profile', of: 'channel', View: ProfileSection},
  {id: 'defaults', name: 'Video defaults', of: 'channel', View: DefaultsSection},
  {id: 'instructions', name: 'Instructions', of: 'channel', View: InstructionsSection},
  {id: 'models', name: 'Models', of: 'channel', View: ModelsSection},
  {id: 'limits', name: 'Spending limits', of: 'channel', View: LimitsSection},
  {id: 'memory', name: 'Lessons and requests', of: 'channel', View: MemorySection},
  {id: 'accounts', name: 'Accounts and keys', of: 'studio', View: AccountsSection},
  {id: 'computer', name: 'This computer', of: 'studio', View: ComputerSection},
  {id: 'devices', name: 'Phones and talking', of: 'studio', View: DevicesSection},
];

export function Settings({section, channel}: {section?: string; channel?: string}) {
  const {ws, toast, title} = useStudio();
  const [s, setS] = useState<ChannelSettings | null>(null);
  const name = ws?.channels.find((c) => c.id === channel)?.name ?? channel ?? '';
  const open = SECTIONS.find((x) => x.id === section && (channel || x.of === 'studio')) ?? SECTIONS.find((x) => x.of === (channel ? 'channel' : 'studio'))!;
  useEffect(() => { title(`${open.name}, Settings`); }, [title, open.name]);
  const reload = useCallback(() => { if (channel) api.settings(channel).then(setS, (e) => toast(errText(e), true)); }, [channel, toast]);
  useEffect(() => { setS(null); reload(); }, [reload]);
  // Each change is merged into the latest saved models (not the ones from the last render), one save at a time.
  const latest = useRef<Models | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => { latest.current = s?.models ?? null; }, [s?.models]);
  const saveModels = (change: Partial<Models>) => {
    if (!channel) return;
    latest.current = {...(latest.current as Models), ...change};
    setS((x) => x && {...x, models: {...x.models, ...change}});
    queue.current = queue.current.then(async () => {
      try { const r = await api.saveModels(channel, latest.current as Models); latest.current = {...r.models, ...latest.current}; toast('Saved'); }
      catch (e) { toast(errText(e), true); reload(); }
    });
  };
  const props = {name, setS, reload, saveModels};
  const group = (of: Section['of'], label: string) => (
    <div className="setup-group" role="group" aria-label={label}><span className="setup-label">{label}</span>
      {SECTIONS.filter((x) => x.of === of).map((x) => <a key={x.id} href={href({page: 'settings', section: x.id, channel})} aria-current={x === open ? 'page' : undefined}>{x.name}</a>)}</div>
  );
  return (
    <main className="page">
      <PageHead title="Settings" />
      <div className="setup-wrap">
        <select className="input setup-pick" aria-label="Settings section" value={open.id} onChange={(e) => go({page: 'settings', section: e.target.value, channel})}>
          {(['channel', 'studio'] as const).filter((of) => channel || of === 'studio').map((of) => <optgroup key={of} label={of === 'channel' ? name : 'The whole studio'}>{SECTIONS.filter((x) => x.of === of).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}
        </select>
        <nav className="setup-nav" aria-label="Settings sections">
          {channel ? group('channel', name) : null}
          {group('studio', 'The whole studio')}
        </nav>
        <div className="setup-body">
          {open.of === 'studio' ? <open.View key={open.id} channel={channel} s={s} {...props} />
            : s && channel ? <open.View key={`${open.id}/${channel}`} channel={channel} s={s} {...props} />
            : <section className="panel"><span className="muted"><span className="dot live" /> Loading…</span></section>}
        </div>
      </div>
    </main>
  );
}
