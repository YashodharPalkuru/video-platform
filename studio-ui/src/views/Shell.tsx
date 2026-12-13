/**
 * The studio's top bar and the channel's left nav (13 Dec workflow redesign).
 * Top bar, on every page: Video studio · channel switcher / where you are · Jump to (⌘K) · Needs you · Claude · You.
 * Channel nav (left, on channel pages): Home, Videos, Publish, Library, Insights, Settings. A video page swaps it for its stages.
 */
import {useEffect, useMemo, useRef, useState} from 'react';
import {Avatar, Dialog, Icon, Popover, SegmentedControl, Select, Text, useTheme} from '../ui';
import type {ChannelInfo, WorkspaceInfo} from '../../../src/studio/api-types';
import {DICTATION_LANGS, getDictationLang, setDictationLang, speechSupported} from '../parts/Dictation';
import {go, href, PAGE, type Route} from '../route';
import {needsOf} from '../needs';
import {STAGES} from '../../../src/studio/steps';

/** Opens the Claude chat of the page (a video's own Claude, else the studio-wide one). The chat components listen. */
export const toggleClaude = () => dispatchEvent(new CustomEvent('st-claude'));

export function ChannelSwitcher({ws, channel}: {ws: WorkspaceInfo; channel?: ChannelInfo}) {
  return (
    <Popover className="st-switch" align="start" label="Switch YouTube channel"
      trigger={<span className="st-switch-trigger"><Avatar name={channel?.name ?? 'No channel'} size="sm" /><span className="st-switch-name">{channel?.name ?? 'No channel yet'}</span><span className="st-sr">: switch channel</span></span>}>
      <div className="st-menu">
        <nav aria-label="YouTube channels" className="st-menu-group">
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
        <div className="st-menu-group">
          <a className="st-menu-item" href={href({channel: PAGE.newChannel})}><Icon name="plus" size="sm" />New YouTube channel</a>
        </div>
      </div>
    </Popover>
  );
}

/** The one global "Needs you": its count follows the same rule as Home's inbox (src needs.ts). */
export function NeedsYouButton({channel}: {channel?: ChannelInfo}) {
  const needs = needsOf(channel);
  if (!channel) return null;
  return (
    <a className={`st-needs-btn${needs.length ? '' : ' is-clear'}`} href={href({channel: channel.id})} title={`${needs.length} video${needs.length === 1 ? ' needs' : 's need'} you`}>
      <span className="st-needs-word">Needs you</span> <span className="st-needs-n">{needs.length}</span>
    </a>
  );
}

export function ClaudeButton() {
  return <button className="st-claude-btn" onClick={toggleClaude}><Icon name="claude" size="sm" /><span className="st-claude-word">Claude</span></button>;
}

/** You: studio-wide things (new channel, setup), this browser's theme and dictation. Channel things live in Settings. */
export function YouMenu({ws}: {ws: WorkspaceInfo}) {
  const {preference, setTheme} = useTheme();
  const [dictation, setDictation] = useState(getDictationLang);
  const claudeOk = !!ws.claude?.available && !/not signed in/.test(ws.claude.auth ?? '');
  return (
    <Popover className="st-you" align="end" label="You: setup, theme, dictation"
      trigger={<span className="st-you-trigger"><Avatar name={ws.reviewer || 'You'} size="sm" /><span className="st-sr">You: setup, theme, dictation</span></span>}>
      <div className="st-menu">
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

/** Jump to (⌘K / Ctrl+K): any video, any step of the open video, or a channel page. Type, then Enter or click. */
export function JumpTo({ws, channel, route}: {ws: WorkspaceInfo; channel?: ChannelInfo; route: Route}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); } };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, []);
  useEffect(() => { if (open) { setQ(''); setSel(0); } }, [open]);
  const items = useMemo(() => {
    if (!channel) return [];
    const ch = channel.id;
    const list: {label: string; hint: string; to: Route}[] = [
      ...channelPages(channel).map((p) => ({label: p.label, hint: 'Channel', to: p.to})),
      ...channel.videos.map((v) => ({label: v.title, hint: 'Video', to: {channel: ch, slug: v.slug}})),
      ...(route.slug && channel.videos.some((v) => v.slug === route.slug)
        ? STAGES.map((s) => ({label: s.name, hint: 'Stage of this video', to: {channel: ch, slug: route.slug, tab: 'steps', item: `stage:${s.id}`}}))
        : []),
      ...ws.channels.filter((c) => c.id !== ch).map((c) => ({label: c.name, hint: 'Switch channel', to: {channel: c.id}})),
    ];
    const t = q.trim().toLowerCase();
    return (t ? list.filter((i) => i.label.toLowerCase().includes(t)) : list).slice(0, 12);
  }, [channel, ws.channels, route.slug, q]);
  const pick = (i: number) => { const it = items[i]; if (it) { setOpen(false); go(it.to); } };
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className="st-jump" onClick={() => setOpen(true)} aria-keyshortcuts="Meta+K Control+K">
        <Icon name="search" size="sm" /><span className="st-jump-word">Jump to…</span><kbd className="st-kbd-hint" aria-hidden="true">⌘K</kbd>
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Jump to">
        <div className="st-jumpbox">
          <input ref={input} autoFocus className="st-jump-input" aria-label="Video, stage or page" placeholder="Type a video, a stage or a page" value={q}
            role="combobox" aria-expanded="true" aria-controls="st-jump-list" aria-activedescendant={items[sel] ? `st-jump-${sel}` : undefined}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              if (e.key === 'Enter') { e.preventDefault(); pick(sel); }
            }} />
          <ul id="st-jump-list" role="listbox" aria-label="Matches" className="st-jump-list">
            {items.map((it, i) => (
              <li key={`${it.hint}-${it.label}-${i}`} id={`st-jump-${i}`} role="option" aria-selected={i === sel} className={i === sel ? 'is-sel' : undefined}
                onMouseEnter={() => setSel(i)} onClick={() => pick(i)}>
                <span className="st-grow">{it.label}</span><Text variant="caption" tone="secondary">{it.hint}</Text>
              </li>
            ))}
            {!items.length && <li className="st-jump-none"><Text variant="body-s" tone="secondary">Nothing matches.</Text></li>}
          </ul>
        </div>
      </Dialog>
    </>
  );
}

/** The channel's pages, in the order of the work. */
export const channelPages = (channel: ChannelInfo) => {
  const ch = channel.id;
  const ready = channel.videos.filter((v) => v.stage === 'publish').length;
  const library = (channel.panels ?? []).some((p) => p.at === 'library');
  return [
    {key: 'home', label: 'Home', icon: 'home' as const, to: {channel: ch} as Route},
    {key: PAGE.videos, label: 'Videos', icon: 'list' as const, count: String(channel.videos.length), to: {channel: ch, slug: PAGE.videos}},
    {key: PAGE.publish, label: 'Publish', icon: 'upload' as const, count: ready ? `${ready} ready` : undefined, to: {channel: ch, slug: PAGE.publish}},
    ...(library ? [{key: PAGE.library, label: 'Library', icon: 'book' as const, to: {channel: ch, slug: PAGE.library}}] : []),
    {key: PAGE.insights, label: 'Insights', icon: 'graph' as const, to: {channel: ch, slug: PAGE.insights}},
    {key: PAGE.profile, label: 'Settings', icon: 'settings' as const, to: {channel: ch, slug: PAGE.profile}},
  ];
};

export function ChannelNav({channel, route}: {channel: ChannelInfo; route: Route}) {
  const here = route.slug === PAGE.skills ? PAGE.profile : route.slug ?? 'home';
  const running = channel.videos.filter((v) => v.live).length;
  return (
    <nav className="st-chnav" aria-label="Channel">
      <ul>
        {channelPages(channel).map((p) => (
          <li key={p.key}>
            <a href={href(p.to)} aria-current={p.key === here ? 'page' : undefined} className="st-chnav-item">
              <Icon name={p.icon} size="sm" /><span className="st-grow">{p.label}</span>{p.count && <span className="st-chnav-count">{p.count}</span>}
            </a>
          </li>
        ))}
      </ul>
      <Text variant="caption" tone="secondary" className="st-chnav-foot">{channel.videos.length} video{channel.videos.length === 1 ? '' : 's'}{running ? ` · ${running} running` : ''}</Text>
    </nav>
  );
}
