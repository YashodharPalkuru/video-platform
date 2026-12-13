/**
 * YouTube channel profile: Getting started (packages, keys, Claude), Profile (channel.yaml fields), Keys (write-only,
 * kept in the channel's .env), Rules (CLAUDE.md + playbook/, what Claude follows for this channel). Edit any time.
 */
import {useCallback, useEffect, useState} from 'react';
import {Alert, Badge, Button, Icon, Input, RadioGroup, Select, Skeleton, Tabs, Text, Textarea, useToast} from '../ui';
import type {ChannelInfo, ChannelProfile, ChannelSettings, KeyStatus} from '../../../src/studio/api-types';
import {api} from '../api';
import {go, PAGE} from '../route';
import {langName} from '../format';
import {SetupChecks} from './SetupPage';
import {SkillsPage} from './SkillsPage';

const PROVIDERS = [
  {value: 'draft', label: 'Draft (free, robotic: for timing only)'},
  {value: 'elevenlabs', label: 'ElevenLabs'}, {value: 'google', label: 'Google Text-to-Speech'},
  {value: 'azure', label: 'Azure Speech'}, {value: 'sarvam', label: 'Sarvam (Indian languages)'}, {value: 'espeak', label: 'eSpeak (free, offline)'},
];

export function ProfilePage({channel, tab, item, onSaved}: {channel: ChannelInfo; tab?: string; item?: string; onSaved: () => void}) {
  const [s, setS] = useState<ChannelSettings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => api.settings(channel.id).then((x) => { setS(x); setErr(null); }, (e) => setErr(e.message)), [channel.id]);
  useEffect(() => { load(); }, [load]);
  if (err) return <div className="st-page"><Alert variant="error" title="Could not read the channel profile">{err}</Alert></div>;
  if (!s) return <div className="st-page"><Skeleton width="40%" height={32} /><Skeleton height={240} /></div>;
  const needKeys = s.keys.filter((k) => k.needed && !k.set);
  const t = tab ?? (!s.installed || needKeys.length ? 'start' : 'profile');
  const open = (id: string, it?: string) => go({channel: channel.id, slug: PAGE.profile, tab: id, item: it});
  const tabs = [
    {id: 'start', label: 'Getting started', content: <Start s={s} channel={channel} reload={load} open={open} />},
    {id: 'profile', label: 'Profile', content: <ProfileForm s={s} channel={channel} onSaved={() => { load(); onSaved(); }} />},
    {id: 'keys', label: `Keys${needKeys.length ? ` · ${needKeys.length} missing` : ''}`, content: <Keys s={s} channel={channel} onChange={(keys) => setS({...s, keys})} />},
    {id: 'rules', label: 'Rules for Claude', content: <Rules s={s} channel={channel} item={item} open={open} />},
    {id: 'skills', label: 'Skills', content: <SkillsPage channel={channel} inTab />},
  ];
  return (
    <div className="st-page">
      <header className="st-head">
        <div className="st-head-title">
          <Text variant="caption" tone="secondary">Settings · {s.root}</Text>
          <Text as="h1" variant="headline-m">{s.profile.name}</Text>
          <Text variant="body-s" tone="secondary">{[s.profile.handle, s.profile.languages.map(langName).join(', '), s.profile.audience.niche].filter(Boolean).join(' · ')}</Text>
        </div>
      </header>
      <Tabs label="Channel profile" value={t} onChange={(id) => open(id)} tabs={tabs.map((x) => ({...x, content: x.id === t ? x.content : null}))} />
    </div>
  );
}

/** Getting started: what is left before the first video. */
function Start({s, channel, reload, open}: {s: ChannelSettings; channel: ChannelInfo; reload: () => void; open: (t: string) => void}) {
  const toast = useToast();
  const [install, setInstall] = useState(s.install);
  useEffect(() => {
    if (install?.status !== 'running') return;
    const t = setInterval(async () => { const st = await api.installState(channel.id); setInstall(st ?? undefined); if (st && st.status !== 'running') { clearInterval(t); reload(); } }, 1500);
    return () => clearInterval(t);
  }, [install?.status, channel.id, reload]);
  const needKeys = s.keys.filter((k) => k.needed && !k.set);
  const voices = Object.keys(s.profile.voices).length;
  const items: {done: boolean | 'info'; title: string; body: string; action?: React.ReactNode}[] = [
    {done: s.installed, title: 'Install packages', body: s.installed ? 'Platform and video kit are installed in the channel.' : 'Installs the platform and video kit (needs the GitHub Packages token, see Setup).',
      action: <Button size="sm" variant={s.installed ? 'ghost' : 'primary'} loading={install?.status === 'running'} onClick={async () => { try { setInstall(await api.install(channel.id)); } catch (e) { toast((e as Error).message, {variant: 'error'}); } }}>{s.installed ? 'Reinstall' : 'Install'}</Button>},
    {done: voices > 0, title: 'Pick a narrator per language', body: voices ? `${voices} language${voices > 1 ? 's' : ''} have a voice.` : 'Drafts use a free voice; the final voice is your pick (Profile → Voices).', action: <Button size="sm" variant="ghost" onClick={() => open('profile')}>Profile</Button>},
    {done: !needKeys.length, title: 'Voice API keys', body: needKeys.length ? `Missing: ${needKeys.map((k) => k.label).join(', ')}.` : 'Every key your voices need is set (or none is needed yet).', action: <Button size="sm" variant="ghost" onClick={() => open('keys')}>Keys</Button>},
    {done: 'info', title: 'Rules for Claude', body: 'CLAUDE.md and playbook/ say how this channel writes, looks and sounds. Starter files are in place; make them yours.', action: <Button size="sm" variant="ghost" onClick={() => open('rules')}>Rules</Button>},
  ];
  return (
    <div className="st-stack st-narrow">
      <ol className="st-todo">
        {items.map((x) => (
          <li key={x.title} className={x.done === true ? 'is-done' : ''}>
            <Icon name={x.done === 'info' ? 'file' : x.done ? 'circle-check' : 'clock'} size="sm" label={x.done === 'info' ? 'Any time' : x.done ? 'Done' : 'To do'} />
            <div className="st-check-body"><Text variant="label">{x.title}</Text><Text variant="body-s" tone="secondary">{x.body}</Text></div>
            {x.action}
          </li>
        ))}
      </ol>
      {install && install.status !== 'done' && <pre className="st-log" tabIndex={0} aria-label="npm install log">{install.log.slice(-40).join('\n')}</pre>}
      <Text as="h2" variant="title">This computer</Text>
      <SetupChecks compact />
    </div>
  );
}

function ProfileForm({s, channel, onSaved}: {s: ChannelSettings; channel: ChannelInfo; onSaved: () => void}) {
  const toast = useToast();
  const [p, setP] = useState<ChannelProfile>(s.profile);
  const [langs, setLangs] = useState(s.profile.languages.join(', '));
  const [banned, setBanned] = useState(s.profile.banned.join('\n'));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const languages = langs.split(/[\s,]+/).filter(Boolean);
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const voices = Object.fromEntries(Object.entries(p.voices).filter(([l, v]) => languages.includes(l) && v.provider && v.voice));
      const r = await api.saveProfile(channel.id, {...p, languages, baseLanguage: languages.includes(p.baseLanguage) ? p.baseLanguage : languages[0], voices, banned: banned.split('\n')});
      setP(r.profile); toast('Profile saved to channel.yaml'); onSaved();
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
  const tri = (v?: boolean) => (v === true ? 'yes' : v === false ? 'no' : '');
  const fromTri = (v: string) => (v === 'yes' ? true : v === 'no' ? false : undefined);
  return (
    <div className="st-stack st-narrow">
      <Section title="Channel">
        <Input label="Name" required value={p.name} onChange={(e) => setP({...p, name: e.target.value})} />
        <Input label="YouTube handle" optional value={p.handle ?? ''} onChange={(e) => setP({...p, handle: e.target.value || undefined})} placeholder="@mychannel" />
        <Textarea label="Description" optional rows={2} value={p.description ?? ''} onChange={(e) => setP({...p, description: e.target.value})} />
      </Section>
      <Section title="Audience">
        <Input label="Country" value={p.audience.country ?? ''} maxLength={2} onChange={(e) => setP({...p, audience: {...p.audience, country: e.target.value}})} hint="Two letters. Sets units and spelling." />
        <Input label="Level" value={p.audience.level ?? ''} onChange={(e) => setP({...p, audience: {...p.audience, level: e.target.value}})} />
        <Textarea label="Niche" rows={2} value={p.audience.niche ?? ''} onChange={(e) => setP({...p, audience: {...p.audience, niche: e.target.value}})} />
      </Section>
      <Section title="Languages and voices">
        <Input label="Languages" value={langs} onChange={(e) => setLangs(e.target.value)} hint="Comma-separated codes." />
        <Select label="Base language" value={languages.includes(p.baseLanguage) ? p.baseLanguage : languages[0]} onChange={(e) => setP({...p, baseLanguage: e.target.value})}
          options={languages.map((l) => ({value: l, label: `${langName(l)} (${l})`}))} hint="Scripts are written in it; the others are translations." />
        {languages.map((l) => {
          const v = p.voices[l] ?? {provider: '', voice: ''};
          const setV = (nv: Partial<typeof v>) => setP({...p, voices: {...p.voices, [l]: {...v, ...nv}}});
          return (
            <fieldset key={l} className="st-fieldset">
              <legend>{langName(l)} narrator</legend>
              <Select label="Provider" value={v.provider} placeholder="Not picked yet" onChange={(e) => setV({provider: e.target.value})} options={PROVIDERS} />
              <Input label="Voice id" value={v.voice} onChange={(e) => setV({voice: e.target.value})} hint="From the provider, or try voices with vp audition." />
            </fieldset>
          );
        })}
      </Section>
      <Section title="Budget">
        <Input label="Voice credits per run" type="number" min={1} value={String(p.budget.perRun)} onChange={(e) => setP({...p, budget: {...p.budget, perRun: Number(e.target.value)}})} />
        <Input label="Voice credits per month" type="number" min={1} value={String(p.budget.perMonth)} onChange={(e) => setP({...p, budget: {...p.budget, perMonth: Number(e.target.value)}})} />
        <Select label="Money cap currency" value={p.budget.spend?.currency ?? 'INR'} onChange={(e) => setP({...p, budget: {...p.budget, spend: {...p.budget.spend, currency: e.target.value as 'USD' | 'INR'}}})} options={[{value: 'INR', label: '₹ INR'}, {value: 'USD', label: '$ USD'}]} />
        <Input label="Money cap per month" optional type="number" min={0} value={p.budget.spend?.perMonth?.toString() ?? ''} onChange={(e) => setP({...p, budget: {...p.budget, spend: {currency: p.budget.spend?.currency ?? 'INR', ...p.budget.spend, perMonth: num(e.target.value)}}})} hint="All paid work: voice, auditions, priced APIs. Blank: no cap." />
        <Input label="Money cap per video" optional type="number" min={0} value={p.budget.spend?.perVideo?.toString() ?? ''} onChange={(e) => setP({...p, budget: {...p.budget, spend: {currency: p.budget.spend?.currency ?? 'INR', ...p.budget.spend, perVideo: num(e.target.value)}}})} />
      </Section>
      {p.models && <ModelsSection m={p.models} onChange={(values) => setP({...p, models: {...p.models!, values}})} />}
      <Section title="YouTube">
        <Input label="Channel id" optional value={p.youtube.channelId ?? ''} onChange={(e) => setP({...p, youtube: {...p.youtube, channelId: e.target.value || undefined}})} placeholder="UC…" hint="Uploads refuse a sign-in to another channel." />
        <Select label="Upload as" value={p.youtube.privacy} onChange={(e) => setP({...p, youtube: {...p.youtube, privacy: e.target.value as 'private' | 'unlisted'}})} options={[{value: 'private', label: 'Private'}, {value: 'unlisted', label: 'Unlisted'}]} hint="Never public: you publish in YouTube Studio after checking." />
        <Input label="Category" value={p.youtube.category ?? ''} onChange={(e) => setP({...p, youtube: {...p.youtube, category: e.target.value}})} />
        <RadioGroup label="Made for kids" value={tri(p.youtube.madeForKids)} onChange={(v: string) => setP({...p, youtube: {...p.youtube, madeForKids: fromTri(v)}})} options={[{value: 'no', label: 'No'}, {value: 'yes', label: 'Yes'}, {value: '', label: 'Not decided'}]} />
        <RadioGroup label="Realistic AI-made content" value={tri(p.youtube.containsSyntheticMedia)} onChange={(v: string) => setP({...p, youtube: {...p.youtube, containsSyntheticMedia: fromTri(v)}})} options={[{value: 'no', label: 'No'}, {value: 'yes', label: 'Yes'}, {value: '', label: 'Not decided'}]} />
      </Section>
      <Section title="Words never to say">
        <Textarea label="Banned phrases" rows={4} value={banned} onChange={(e) => setBanned(e.target.value)} hint="One per line. vp check fails a script that uses one." />
      </Section>
      {err && <Alert variant="error" title="Not saved">{err}</Alert>}
      <div className="st-row st-sticky-actions">
        <Button variant="primary" icon="check" loading={busy} onClick={save}>Save profile</Button>
        <Text variant="caption" tone="secondary">Writes channel.yaml; comments and other settings stay as they are.</Text>
      </div>
    </div>
  );
}

const MODEL_OPTIONS = [
  {value: 'haiku', label: 'Haiku', note: 'fastest, cheapest'}, {value: 'sonnet', label: 'Sonnet', note: ''}, {value: 'opus', label: 'Opus', note: '2× Sonnet'},
  {value: 'fable', label: 'Fable', note: 'most capable, 2× Opus'}, {value: 'account', label: 'Account default', note: 'what your Claude sign-in uses'},
  // Other coding agents (src/agents): need their CLI installed and signed in (Setup). Not for the video lead.
  {value: 'codex:gpt-6.3-astra', label: 'OpenAI GPT-6.3 Astra (Codex)', note: 'API $8/$40 per 1M'}, {value: 'codex:gpt-6.2-sol', label: 'OpenAI GPT-6.2 Sol (Codex)', note: 'API $2/$10 per 1M'},
  {value: 'codex:default', label: 'OpenAI Codex default', note: 'what your ChatGPT sign-in uses'},
  {value: 'agy:default', label: 'Gemini via Antigravity', note: 'your Google AI plan default'},
  {value: 'gemini:gemini-3.8-flash', label: 'Gemini 3.8 Flash (Gemini CLI, API key)', note: 'API $0.75/$3.75 per 1M'},
];
const CLAUDE_ONLY = (v: string) => !v.includes(':') || v.startsWith('claude:');
const modelName = (v: string) => MODEL_OPTIONS.find((o) => o.value === v)?.label ?? v;
type Models = NonNullable<ChannelProfile['models']>;
type ModelRow = {id: string; label: string; hint: string; value: string; platform: string; set: (x: string) => Models['values']};
/**
 * Which Claude model each kind of run uses. One switch for every run on top; below it one row per kind of run, with
 * the platform default marked. Only what differs from the platform is written to channel.yaml.
 */
function ModelsSection({m, onChange}: {m: Models; onChange: (v: Models['values']) => void}) {
  const v = m.values, pf = m.platform, all = v.all ?? '';
  const step = (id: string, label: string, hint: string): ModelRow => ({id, label, hint, value: v.steps[id], platform: pf.steps[id], set: (x) => ({...v, steps: {...v.steps, [id]: x}})});
  const other = (id: 'fix' | 'lead' | 'review', label: string, hint: string): ModelRow => ({id, label, hint, value: v[id], platform: pf[id], set: (x) => ({...v, [id]: x})});
  const groups: {title: string; rows: ModelRow[]}[] = [
    {title: 'Steps', rows: [
      step('topic', 'Topic', 'Picks the angle and writes the brief.'), step('research', 'Research', 'Finds and checks the sources.'),
      step('script', 'Script', 'Writes the hook and the narration.'), step('media', 'Media', 'Finds real images, screenshots and cutouts.'), step('visuals', 'Visuals', 'Plans every scene of the storyboard.'),
      step('thumbnail', 'Thumbnail', 'Titles and thumbnail variants.'), step('localize', 'Localize', 'Adapts the narration to your other languages.'),
      step('publish', 'Publish pack', 'Description, chapters, tags.'),
    ]},
    {title: 'Other runs', rows: [
      other('fix', 'Scene fixes', 'A rerun that edits only the scenes a check named.'), other('lead', 'Video lead', 'Briefs each step and checks its result.'),
      other('review', 'Review without a lead', 'The read-only check when the lead is off for a step.'),
    ]},
  ];
  const changed = groups.flatMap((g) => g.rows).filter((r) => r.value !== r.platform).length;
  const options = (cur: string, def?: string, claudeOnly = false) => [
    ...MODEL_OPTIONS.filter((o) => !claudeOnly || CLAUDE_ONLY(o.value)).map((o) => ({value: o.value, label: `${o.label}${o.value === def ? ' · platform default' : o.note ? ` · ${o.note}` : ''}`})),
    ...(MODEL_OPTIONS.some((o) => o.value === cur) || !cur ? [] : [{value: cur, label: cur}]),
  ];
  return (
    <section className="st-stack st-models">
      <div className="st-models-head">
        <div className="st-check-body">
          <Text as="h2" variant="title">Models and agents</Text>
          <Text variant="body-s" tone="secondary">The studio starts every run on the model set here: Claude, or OpenAI and Gemini models through their own coding agents (install and sign in: Setup). The video lead stays on Claude. Rows you leave alone follow the platform, also when its defaults change.</Text>
        </div>
        {(changed > 0 || all) && <Button variant="secondary" size="sm" icon="refresh-cw" onClick={() => onChange({...pf, all: undefined})}>Reset to platform</Button>}
      </div>
      <div className={`st-model-all${all ? ' is-on' : ''}`}>
        <div className="st-model-what">
          <Text variant="label">One model for every run</Text>
          <Text variant="caption" tone="secondary">{all ? `Every step, scene fix, lead and review runs on ${modelName(all)}. The rows below are kept for when you turn this off.` : 'Off. Each kind of run uses its own row below.'}</Text>
        </div>
        <Select hideLabel label="One model for every run" className="st-model-pick" value={all} options={[{value: '', label: 'Off · use the rows below'}, ...options(all)]}
          onChange={(e) => onChange({...v, all: e.target.value || undefined})} />
      </div>
      {groups.map((g) => (
        <div key={g.title} className={`st-model-group${all ? ' is-off' : ''}`} role="group" aria-label={g.title}>
          <div className="st-model-title"><Text variant="caption" tone="secondary">{g.title}</Text>{all && <Text variant="caption" tone="secondary">Not used while one model is set</Text>}</div>
          <ul className="st-model-list">
            {g.rows.map((r) => (
              <li key={r.id} className="st-model-row">
                <div className="st-model-what">
                  <span className="st-row st-wrap"><Text variant="label">{r.label}</Text>{r.value !== r.platform && <Badge variant="info" title={`Platform default: ${modelName(r.platform)}`}>Changed</Badge>}</span>
                  <Text variant="caption" tone="secondary">{r.hint}</Text>
                </div>
                <Select hideLabel label={`Model for ${r.label}`} className="st-model-pick" disabled={!!all} value={r.value} options={options(r.value, r.platform, r.id === 'lead')} onChange={(e) => onChange(r.set(e.target.value))} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Section({title, children}: {title: string; children: React.ReactNode}) {
  return <section className="st-stack"><Text as="h2" variant="title">{title}</Text><div className="st-form">{children}</div></section>;
}

function Keys({s, channel, onChange}: {s: ChannelSettings; channel: ChannelInfo; onChange: (k: KeyStatus[]) => void}) {
  const toast = useToast();
  const [vals, setVals] = useState<Record<string, string>>({});
  const save = async (name: string, value: string) => {
    try { const r = await api.setKey(channel.id, name, value); onChange(r.keys); setVals({...vals, [name]: ''}); toast(value ? `${name} saved` : `${name} removed`); }
    catch (e) { toast((e as Error).message, {variant: 'error'}); }
  };
  return (
    <div className="st-stack st-narrow">
      <Alert variant="info" title="Where keys go">Saved in this channel's .env (only you can read it, never committed, never sent back to the browser). Keys set in your shell also count.</Alert>
      <ul className="st-checks">
        {s.keys.map((k) => (
          <li key={k.name} className={`st-check ${k.set ? 'is-ok' : k.needed ? 'is-blocking' : 'is-optional'}`}>
            <Icon name={k.set ? 'circle-check' : k.needed ? 'circle-x' : 'minus'} size="sm" label={k.set ? 'Set' : k.needed ? 'Needed' : 'Not set'} />
            <div className="st-check-body">
              <div className="st-row st-wrap"><Text variant="label">{k.label}</Text><Text variant="caption" tone="secondary">{k.name}{k.set ? ` · set${k.from === 'shell' ? ' in your shell' : ''}` : k.needed ? ' · needed by your voices' : ''}</Text></div>
              <div className="st-row">
                <Input label={`New value for ${k.name}`} className="st-grow st-key-input" type="password" autoComplete="off" value={vals[k.name] ?? ''} onChange={(e) => setVals({...vals, [k.name]: e.target.value})} placeholder={k.set ? 'Replace…' : 'Paste key'} />
                <Button size="sm" variant="secondary" disabled={!vals[k.name]} onClick={() => save(k.name, vals[k.name])}>Save</Button>
                {k.set && k.from === 'channel' && <Button size="sm" variant="ghost" onClick={() => save(k.name, '')}>Remove</Button>}
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Text variant="caption" tone="secondary">YouTube upload sign-in is separate (vp youtube login): Google's tokens stay in ~/.config/video-platform/youtube/.</Text>
    </div>
  );
}

function Rules({s, channel, item, open}: {s: ChannelSettings; channel: ChannelInfo; item?: string; open: (t: string, it?: string) => void}) {
  const toast = useToast();
  const path = item && s.rules.some((r) => r.path === item) ? item : s.rules[0]?.path;
  const [text, setText] = useState<string | null>(null);
  const [orig, setOrig] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!path) return; setText(null); api.text(channel.id, path).then((t) => { setText(t); setOrig(t); }, () => { setText(''); setOrig(''); }); }, [channel.id, path]);
  const save = async () => {
    setBusy(true);
    try { await api.saveRule(channel.id, path!, text ?? ''); setOrig(text ?? ''); toast(`${path} saved`); }
    catch (e) { toast((e as Error).message, {variant: 'error'}); }
    finally { setBusy(false); }
  };
  return (
    <div className="st-split">
      <nav className="st-steps" aria-label="Rule files">
        <ol>
          {s.rules.map((r) => (
            <li key={r.path}>
              <button className={`st-step ${r.path === path ? 'is-current' : ''}`} aria-current={r.path === path ? 'true' : undefined} onClick={() => open('rules', r.path)}>
                <span className="st-step-name"><span className="st-rule-title">{r.path === 'CLAUDE.md' ? 'CLAUDE.md' : r.title}</span><span className="st-rule-path">{r.path === 'CLAUDE.md' ? 'read on every Claude run' : r.path}</span></span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div className="st-detail">
        <Alert variant="info" title="How rules reach Claude">CLAUDE.md is read on every Claude run in this channel. Each step's skill reads its playbook file first, and the playbook wins over the skill's defaults. Hard limits (length, pace, banned words, claims) are checked by vp, whatever the text says.</Alert>
        {path && (text === null ? <Skeleton height={320} /> : (
          <>
            <Textarea label={path} rows={22} value={text} onChange={(e) => setText(e.target.value)} className="st-editor" spellCheck={false} />
            <div className="st-row">
              <Button variant="primary" icon="check" loading={busy} disabled={text === orig} onClick={save}>Save</Button>
              <Button variant="ghost" disabled={text === orig} onClick={() => setText(orig)}>Undo changes</Button>
              <Text variant="caption" tone="secondary">Saved in the channel repo; commit it with git like any file.</Text>
            </div>
          </>
        ))}
      </div>
    </div>
  );
}
