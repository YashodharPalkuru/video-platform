/**
 * New YouTube channel: 1) setup checks, 2) channel details (same answers as `vp create-channel`). Creating writes a
 * channel repo from the platform template next to the others, commits it, adds it to workspace.yaml, then opens its
 * profile on "Finish setup" (packages, voice keys, rules).
 */
import {useState} from 'react';
import {Alert, Button, Input, RadioGroup, Text, Textarea, useToast} from '@studio/monodot-react';
import {api} from '../api';
import {SetupChecks} from './SetupPage';

const LANGS = 'en, hi, te, es, pt, fr, de, ta, kn, ml, mr, bn, gu, ja, ko, ar';

export function NewChannelPage({first, onCreated}: {first: boolean; onCreated: (id: string) => void}) {
  const toast = useToast();
  const [ready, setReady] = useState<boolean | null>(null);
  const [f, setF] = useState({name: '', handle: '', country: 'US', niche: '', level: 'curious adults', languages: 'en', owner: '', kids: '', ai: '', folder: ''});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: {target: {value: string}}) => setF({...f, [k]: e.target.value});
  const langs = f.languages.split(/[\s,]+/).map((l) => l.trim()).filter(Boolean);
  const handleOk = !f.handle || /^@[\w.-]+$/.test(f.handle);
  const folder = f.folder || (f.handle ? f.handle.slice(1) : f.name).toLowerCase().normalize('NFKD').replace(/[^\w\s.-]/g, '').trim().replace(/[\s_]+/g, '-');
  const yn = (v: string) => (v === 'yes' ? true : v === 'no' ? false : undefined);
  const create = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api.createChannel({name: f.name.trim(), handle: f.handle.trim() || undefined, country: f.country.trim() || undefined, niche: f.niche.trim() || undefined,
        level: f.level.trim() || undefined, languages: langs, baseLanguage: langs[0], owner: f.owner.trim() || undefined, madeForKids: yn(f.kids), containsSyntheticMedia: yn(f.ai), folder: f.folder.trim() || undefined});
      toast(`${f.name} created${r.git ? ' (git repo with a first commit)' : ''}`);
      onCreated(r.id);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="st-page st-narrow">
      <header className="st-head-title">
        <Text variant="caption" tone="secondary">{first ? 'Welcome' : 'Studio'}</Text>
        <Text as="h1" variant="headline-m">New YouTube channel</Text>
        <Text variant="body" tone="secondary">A channel is its own folder and git repo: its profile (channel.yaml), its rules for Claude (CLAUDE.md, playbook/) and its videos. The platform skills and tools are shared by every channel.</Text>
      </header>

      <section className="st-stack">
        <Text as="h2" variant="title">1. Check this computer</Text>
        <SetupChecks compact onReady={setReady} />
      </section>

      <section className="st-stack" aria-labelledby="nc-details">
        <Text as="h2" variant="title" id="nc-details">2. Channel details</Text>
        {ready === false && <Alert variant="neutral" title="You can create the channel now">Claude runs need the required items above. Fix them any time; the channel waits.</Alert>}
        <div className="st-form">
          <Input label="Channel name" required value={f.name} onChange={set('name')} autoFocus />
          <Input label="YouTube handle" optional value={f.handle} onChange={set('handle')} placeholder="@mychannel" error={handleOk ? undefined : 'Starts with @, then letters, digits, . _ -'} />
          <Input label="Main audience country" value={f.country} onChange={set('country')} hint="Two letters, like US or IN. Sets units and spelling." maxLength={2} />
          <Input label="Audience level" value={f.level} onChange={set('level')} hint="e.g. curious adults, students" />
          <Textarea label="Niche" optional rows={2} value={f.niche} onChange={set('niche')} hint="In a few words: what the channel explains, for whom." />
          <Input label="Languages" value={f.languages} onChange={set('languages')} hint={`Base language first, comma-separated. Codes like ${LANGS}.`} />
          <Input label="Owner" optional value={f.owner} onChange={set('owner')} hint="The person who approves videos." />
          <RadioGroup label="Made for kids?" value={f.kids} onChange={(v: string) => setF({...f, kids: v})} options={[{value: 'no', label: 'No'}, {value: 'yes', label: 'Yes'}, {value: '', label: 'Decide later', description: 'Uploads wait until it is set'}]} />
          <RadioGroup label="Realistic AI-made people, places or events?" value={f.ai} onChange={(v: string) => setF({...f, ai: v})} options={[{value: 'no', label: 'No'}, {value: 'yes', label: 'Yes'}, {value: '', label: 'Decide later', description: 'YouTube asks this per upload'}]} />
          <Input label="Folder" optional value={f.folder} onChange={set('folder')} placeholder={folder || 'my-channel'} hint="Created next to the other channels in this workspace." />
        </div>
        {err && <Alert variant="error" title="Could not create the channel">{err}</Alert>}
        <div className="st-row">
          <Button variant="primary" icon="plus" loading={busy} disabled={!f.name.trim() || !handleOk || !langs.length} onClick={create}>Create channel</Button>
          <Text variant="caption" tone="secondary">Next: install packages, voice keys and rules on the channel profile.</Text>
        </div>
      </section>
    </div>
  );
}

