/** Skills and rules: the platform skills every Claude run loads (read-only), and the channel file that adjusts each. */
import {useEffect, useState} from 'react';
import {Alert, Skeleton, Table, Text} from '../ui';
import type {ChannelInfo, SkillInfo} from '../../../src/studio/api-types';
import {api} from '../api';
import {href, PAGE} from '../route';

export function SkillsPage({channel, inTab}: {channel: ChannelInfo; inTab?: boolean}) {
  const [skills, setSkills] = useState<SkillInfo[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api.skills(channel.id).then((r) => setSkills(r.skills), (e) => setErr(e.message)); }, [channel.id]);
  return (
    <div className={inTab ? 'st-stack' : 'st-page'}>
      <header className="st-head-title">
        {!inTab && <Text variant="caption" tone="secondary">{channel.name}</Text>}
        {!inTab && <Text as="h1" variant="headline-m">Skills and rules</Text>}
        <Text variant="body" tone="secondary">The video skills come from the platform and are the same for every channel; Claude loads them on every studio run. To make a skill behave differently for this channel, edit its playbook file, not the skill.</Text>
      </header>
      <Alert variant="info" title="Three layers, strongest first">
        1. Checks in code: channel.yaml limits and vp check, standard and QA gates. 2. CLAUDE.md in the channel, read on every run. 3. playbook/&lt;step&gt;.md, read by that step's skill and winning over its defaults.
      </Alert>
      {err ? <Alert variant="error" title="Could not list skills">{err}</Alert> : !skills ? <Skeleton height={240} /> : (
        <Table caption="Platform skills" rowKey="name" rows={skills.map((s) => ({...s, key: s.name}))} columns={[
          {key: 'name', label: 'Skill', render: (s) => <code>{s.name}</code>},
          {key: 'description', label: 'What it does', render: (s) => <Text variant="body-s">{s.description}</Text>},
          {key: 'channelFiles', label: 'This channel adjusts it in', render: (s) => s.channelFiles.length
            ? s.channelFiles.map((f) => <a key={f} className="st-linkish" href={href({channel: channel.id, slug: PAGE.profile, tab: 'rules', item: f})}>{f}</a>)
            : <Text variant="caption" tone="secondary">no playbook file</Text>},
        ]} />
      )}
    </div>
  );
}
