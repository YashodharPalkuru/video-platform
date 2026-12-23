/** The chat with the lead: one conversation per video. */
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {agentBin} from '../../src/agents/setup';
import {hasQueued, QUEUED_LABEL, queuedArgs} from '../../src/explainer/harness-step';
import {railLine} from '../../src/explainer/progress';
import {readModels} from '../../src/studio/profile';
import {claudeBin} from '../../src/studio/setup';
import {StudioChat} from '../studio-chat';
import {agentReady, claudeNow} from './agents';
import {runsOf, tools} from './jobs';
import {railOf} from './rail';
import {suggestAfterStory} from './video-setup';
import {PLATFORM, SYNC, WS_DIR} from './workspace';

const VP = `node "${join(PLATFORM, 'cli', 'vp.mjs')}" --channel .`;

export const chat = new StudioChat({
  agent: (id) => {
    if (id === 'claude') { const st = claudeNow(); return st.available && st.signedIn ? {bin: st.bin ?? claudeBin(WS_DIR), promptsFlag: st.promptsFlag} : null; }
    return agentReady(id).ok ? {bin: agentBin(id, WS_DIR)} : null;
  },
  lead: (c) => readModels(c.root).chat,
  platform: PLATFORM, vp: VP,
  rail: (c) => { try { return railLine(railOf(c.root, c.ch, c.slug)); } catch { return undefined; } },
  run: (c, tool, only, note) => tools.start({...c, label: runsOf(c.slug, only, note)[tool].label, args: runsOf(c.slug, only, note)[tool].args}).id,
  queued: (c) => {
    let trace: string;
    try { trace = readFileSync(join(c.root, '.harness', 'runs', `lead-${c.slug}`, 'trace.jsonl'), 'utf8'); } catch { return undefined; }
    const last = tools.list(c.root, c.ch, c.slug).find((j) => j.label === QUEUED_LABEL);
    return hasQueued(trace, last?.startedAt) ? tools.start({...c, label: QUEUED_LABEL, args: queuedArgs(c.slug)}).id : undefined;
  },
  steps: (c) => { try { return railOf(c.root, c.ch, c.slug).map((s) => ({id: s.id, name: s.name, state: s.stale ? 'stale' : s.state})); } catch { return undefined; } },
  onStart: (c) => { void SYNC?.open(c.channel, c.slug); },
  onEnd: (c) => { void SYNC?.save(c.channel, c.slug, 'claude'); try { suggestAfterStory(c); } catch { /* only a suggestion */ } },
});
