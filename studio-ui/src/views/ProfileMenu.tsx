/**
 * Top-right channel profile menu: which YouTube channel this tab works on, switch or create one, open its profile,
 * skills and setup, and the theme. Each browser tab keeps its own channel (it is in the URL).
 */
import {useState} from 'react';
import {Avatar, Icon, Popover, SegmentedControl, Select, Text, useTheme} from '../ui';
import {DICTATION_LANGS, getDictationLang, setDictationLang, speechSupported} from '../parts/Dictation';
import type {ChannelInfo, WorkspaceInfo} from '../../../src/studio/api-types';
import {go, href, PAGE} from '../route';

export function ProfileMenu({ws, channel}: {ws: WorkspaceInfo; channel?: ChannelInfo}) {
  const {preference, setTheme} = useTheme();
  const claude = ws.claude;
  const [dictation, setDictation] = useState(getDictationLang);
  const claudeOk = !!claude?.available && !/not signed in/.test(claude.auth ?? '');
  return (
    <Popover className="st-profile" align="end" label="Channel profile and settings"
      trigger={<span className="st-profile-trigger">
        <Avatar name={channel?.name ?? 'No channel'} size="sm" />
        <span className="st-sr">Channel and settings: </span>
        <span className="st-profile-name">
          <span className="st-profile-title">{channel?.name ?? 'No channel yet'}</span>
          {channel?.handle && <span className="st-profile-handle">{channel.handle}</span>}
        </span>
      </span>}>
      <div className="st-menu">
        {ws.channels.length > 0 && (
          <nav aria-label="Switch YouTube channel" className="st-menu-group">
            <Text variant="caption" tone="secondary">YouTube channels</Text>
            <ul>
              {ws.channels.map((c) => (
                <li key={c.id}>
                  <a className="st-menu-item" href={href({channel: c.id})} aria-current={c.id === channel?.id ? 'page' : undefined}>
                    <Avatar name={c.name} size="sm" />
                    <span className="st-grow">{c.name}{c.handle ? <span className="st-profile-handle"> {c.handle}</span> : null}</span>
                    {c.id === channel?.id && <Icon name="check" size="sm" label="current" />}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div className="st-menu-group">
          {channel && <Text variant="caption" tone="secondary">{channel.name}</Text>}
          {channel && <a className="st-menu-item" href={href({channel: channel.id, slug: PAGE.profile})}><Icon name="user" size="sm" />Channel profile</a>}
          {channel && <a className="st-menu-item" href={href({channel: channel.id, slug: PAGE.skills})}><Icon name="file" size="sm" />Skills and rules</a>}
        </div>
        <div className="st-menu-group">
          <Text variant="caption" tone="secondary">Studio</Text>
          <a className="st-menu-item" href={href({channel: PAGE.newChannel})}><Icon name="plus" size="sm" />New YouTube channel</a>
          <a className="st-menu-item" href={href({channel: PAGE.setup})}>
            <Icon name="settings" size="sm" /><span className="st-grow">Setup</span>
            <span className="st-profile-handle">{claudeOk ? 'Claude ready' : 'Claude: action needed'}</span>
          </a>
        </div>
        <div className="st-menu-group">
          <Text variant="caption" tone="secondary">This browser</Text>
          <SegmentedControl label="Theme" fill value={preference} onChange={(v) => setTheme(v as 'light' | 'dark' | 'system')}
            options={[{value: 'light', label: 'Light'}, {value: 'dark', label: 'Dark'}, {value: 'system', label: 'Auto', description: 'Follow the system setting'}]} />
        </div>
        <div className="st-menu-group">
          {speechSupported()
            ? <Select label="Dictation language" hint="For the mic buttons and hold V to talk." value={dictation} options={DICTATION_LANGS}
                onChange={(e) => { setDictationLang(e.target.value); setDictation(e.target.value); }} />
            : <Text variant="caption" tone="secondary">This browser has no speech input. Use Chrome or Safari, or macOS dictation (press Fn twice) in any box.</Text>}
        </div>
      </div>
    </Popover>
  );
}

/** Go somewhere and close the menu (the menu is keyed on the route, so a new route re-mounts it closed). */
export const openPage = go;
