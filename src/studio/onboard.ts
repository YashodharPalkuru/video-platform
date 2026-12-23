/**
 * Channel onboarding with the owner's agent (Claude unless Settings names another): the owner talks about the channel (typed or dictated), Claude drafts its name,
 * audience and instructions; example videos become style guides (style/<id>/style.md); the instructions can be
 * rewritten from the brief, the style guides and the owner's YouTube channel. Claude runs read-only, once per ask,
 * on the owner's Claude plan, and only returns text: the studio writes the files.
 */
import {spawn} from 'node:child_process';
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {adapter, parseModelRef, priceFor, tokensUsd, type AgentId, type StreamEvent} from '../agents';
import {agentBin, agentRunModel} from '../agents/setup';
import {markAgent} from '../agents/lineage';
import {stopTree} from '../host/os';
import {recordRun} from './run-trace';

/**
 * Which agent answers a one-off job, and how to start it. `model` is a Settings value: "opus" (Claude), "codex:gpt-6.2",
 * "agy" (that agent's own default). `bin` is Claude's binary; other agents come from `binFor` (default: agentBin).
 */
export type AgentRunner = {bin: string; promptsFlag?: boolean; model?: string; binFor?: (id: AgentId) => string;
  /** What the ask is for, and for which video, in the channel's list of runs (`vp harness runs`). */
  step?: string; slug?: string;
  /** The channel folder, when the ask runs in another one. */
  root?: string};
/** @deprecated name kept for callers: any agent, not only Claude. */
export type ClaudeRun = AgentRunner;

/** Marks a process as an agent's run: vp refuses paid and outward commands in it (they happen on the owner's click). */
export const AGENT_RUN_ENV = {VP_AGENT_RUN: '1'};

/**
 * One read-only run of the job's agent → its final answer. An empty answer, a failure or the time limit is an error
 * with a reason the owner can read, never a silent blank.
 */
export const agentOnce = (run: AgentRunner, prompt: string, cwd: string, addDirs: string[] = [], timeoutMs = 6 * 60_000,
  opts: {research?: boolean; onResult?: (e: StreamEvent) => void} = {}) =>
  new Promise<string>((done, fail) => {
    const ref = parseModelRef(run.model);
    const ag = adapter(ref.agent);
    const startedAt = new Date().toISOString();
    let seen: StreamEvent = {}, model = ref.model;
    const record = (ok: boolean, note?: string) => {
      const m = seen.model ?? seen.models?.[0] ?? model ?? agentRunModel(ag.id, seen.session), price = priceFor(m);
      const usd = seen.costUsd ?? (seen.tokens && price ? tokensUsd(seen.tokens, price) : undefined);
      recordRun(run.root ?? cwd, {engine: ag.id, step: run.step ?? 'one-off ask', ...(run.slug ? {slug: run.slug} : {}), startedAt, ok, ...(note ? {note} : {}),
        ...(seen.tokens ? {usage: {...(m ? {model: m} : {}), ...(seen.session ? {session: seen.session} : {}), tokens: seen.tokens, ...(usd !== undefined ? {usd} : {})}} : {})});
    };
    const resolve = (s: string) => { record(true); done(s); };
    const reject = (e: Error) => { record(false, e.message); fail(e); };
    const bin = ag.id === 'claude' ? run.bin : (run.binFor ?? ((id: AgentId) => agentBin(id)))(ag.id);
    const args = ag.args({prompt, addDirs, readOnly: true, promptsFlag: !!run.promptsFlag, ...(opts.research ? {research: true, web: true} : {}), ...(ref.model ? {model: ref.model} : {})});
    // stdin closed for every agent: Antigravity's -p can print nothing with an open stdin pipe (src/agents/google.ts).
    const child = spawn(bin, args, {cwd, env: ag.env({...process.env, ...AGENT_RUN_ENV}), stdio: ['ignore', 'pipe', 'pipe']});
    const unmark = markAgent(child.pid);
    const read = ag.parser();
    let buf = '', result: string | undefined, failed = false, err = '', why = '', timedOut = false;
    const t = setTimeout(() => { timedOut = true; stopTree(child, 'SIGINT'); setTimeout(() => stopTree(child, 'SIGKILL'), 3000).unref(); }, timeoutMs);
    const take = (l: string) => {
      const e = read(l);
      if (e.model) model = e.model;
      if (e.session || e.tokens) seen = {...seen, ...e};
      const bad = e.log?.split('\n').filter((x) => x.startsWith('✗ ')).at(-1);
      if (bad) why = bad.slice(2);
      if (e.result !== undefined || e.error) { if (e.result !== undefined) result = e.result; failed = failed || !!e.error; opts.onResult?.(e); }
    };
    child.stdout.on('data', (b: Buffer) => {
      buf += b.toString();
      const lines = buf.split('\n'); buf = lines.pop() ?? '';
      for (const l of lines) take(l);
    });
    child.stderr.on('data', (b: Buffer) => { err = b.toString().trim().split('\n').at(-1) ?? err; });
    child.on('error', (e) => { clearTimeout(t); reject(new Error(`could not start ${ag.label}: ${e.message}`)); });
    child.on('close', (code) => {
      clearTimeout(t); unmark();
      if (buf.trim()) take(buf);
      if (timedOut) return reject(new Error(`${ag.label} stopped: no answer within ${Math.round(timeoutMs / 60_000) || 1} min`));
      if (result === undefined || failed || !result.trim()) {
        const reason = why || (result?.trim() ? result.slice(0, 200) : '') || err || `exit ${code}`;
        return reject(new Error(`${ag.label} did not answer: ${reason}`));
      }
      resolve(result);
    });
  });
/** @deprecated the old name: runs whichever agent `run.model` names (Claude for a plain model). */
export const claudeOnce = agentOnce;

/** The first ```json block (or the whole answer) as an object. */
export const jsonFrom = (text: string): Record<string, unknown> => {
  const m = text.match(/```json\s*([\s\S]*?)```/) ?? text.match(/(\{[\s\S]*\})/);
  if (!m) throw new Error('Claude did not return the channel as JSON');
  return JSON.parse(m[1]);
};
/** The first ```markdown block, else the answer itself. */
export const markdownFrom = (text: string) => (text.match(/```(?:markdown|md)\s*([\s\S]*?)```/)?.[1] ?? text).trim();

export type ChannelDraft = {name: string; handle?: string; niche: string; level: string; country?: string; instructions: string};
export const toDraft = (o: Record<string, unknown>): ChannelDraft => {
  const s = (k: string, max = 200) => (typeof o[k] === 'string' ? (o[k] as string).trim().slice(0, max) : '');
  const country = s('country', 2).toUpperCase();
  const handle = s('handle', 40).replace(/^@?/, '@').replace(/[^@\w.-]/g, '');
  return {name: s('name', 80) || 'New channel', niche: s('niche', 120), level: s('level', 120) || 'Curious adults',
    ...(handle.length > 1 ? {handle} : {}), ...(/^[A-Z]{2}$/.test(country) ? {country} : {}), instructions: s('instructions', 8000)};
};

const INSTRUCTIONS_SHAPE = `Write the instructions as Markdown the studio's Claude reads before every video of this channel:
short sections with headings: "Who it is for", "What a video does" (the promise and the feeling), "How we explain"
(openings, examples, analogies, units, what to avoid), "Voice and words" (tone, sentence length, words to use or avoid),
"Look" (only if the owner or a style guide says something about it), "Never". Plain words, concrete rules, under 450
words. Use only what the owner and the material below say or clearly imply: do not invent facts about the channel.`;

/** CHANNEL_DRAFT: from the owner's own words to name, audience and first instructions. */
export const channelDraftPrompt = (brief: string) => `CHANNEL_DRAFT
You are setting up a new YouTube explainer channel in the video studio. The owner described it in their own words
(often dictated, so expect filler words and loose grammar):

<owner_brief>
${brief.trim().slice(0, 6000)}
</owner_brief>

Return ONLY a \`\`\`json block with these keys:
- "name": the channel name the owner gave, or a short fitting one (2-4 words)
- "handle": a YouTube handle like @name, or "" if none fits
- "niche": what the channel explains, under 12 words
- "level": who it is for, under 12 words
- "country": the 2-letter country of the main audience if the owner says or clearly implies it, else ""
- "instructions": ${INSTRUCTIONS_SHAPE.replace(/\n/g, ' ')}
Do not read or change any files.`;

/** Everything the channel knows about itself, for a rewrite of its instructions. */
export const channelMaterial = (root: string) => {
  const read = (p: string) => (existsSync(p) ? readFileSync(p, 'utf8').trim() : '');
  const styles = existsSync(join(root, 'style')) ? readdirSync(join(root, 'style')).filter((d) => existsSync(join(root, 'style', d, 'style.md'))) : [];
  return {
    brief: read(join(root, 'brief.md')),
    instructions: read(join(root, 'CLAUDE.md')),
    youtube: read(join(root, 'style', 'youtube-channel.md')),
    styles: styles.map((d) => ({id: d, text: read(join(root, 'style', d, 'style.md'))})),
  };
};

/** INSTRUCTIONS_DRAFT: a new "How this channel explains" from the brief, the style guides and the YouTube channel. */
export const instructionsPrompt = (m: ReturnType<typeof channelMaterial>, ask?: string) => `INSTRUCTIONS_DRAFT
Rewrite this channel's instructions for the video studio's Claude.

${m.brief ? `<owner_brief>\n${m.brief.slice(0, 6000)}\n</owner_brief>\n` : ''}
<current_instructions>
${m.instructions.slice(0, 12000) || '(none yet)'}
</current_instructions>
${m.youtube ? `\n<youtube_channel>\n${m.youtube.slice(0, 6000)}\n</youtube_channel>\n` : ''}${m.styles.map((s) => `\n<style_guide from="${s.id}">\n${s.text.slice(0, 6000)}\n</style_guide>\n`).join('')}
${ask ? `The owner asks: ${ask.slice(0, 2000)}\n` : ''}
${INSTRUCTIONS_SHAPE}
Style guides are studies of example videos: take their approach (structure, pace, kind of pictures, voice), never their
words, characters or branding. Keep any rule from the current instructions that the owner wrote and nothing contradicts.
Return ONLY a \`\`\`markdown block with the body of the "How this channel explains" section (no top-level heading).`;

/** STYLE_GUIDE: Claude studies one example video from its contact sheets, transcript and measures. */
export const styleGuidePrompt = (o: {dir: string; title: string; url?: string; channel?: string; seconds?: number; sheets: string[]; transcript: boolean; measures?: string; deep?: string}) => `STYLE_GUIDE
Study an example video the owner wants their channel to learn from, and write a style guide for it.

Video: ${o.title}${o.channel ? ` (by ${o.channel})` : ''}${o.url ? `, ${o.url}` : ''}${o.seconds ? `, ${Math.round(o.seconds)} s` : ''}
Folder: ${o.dir}
- Contact sheets (frames in time order, left to right, top to bottom; the time is under each frame): ${o.sheets.map((s) => `${o.dir}/${s}`).join(', ')}
${o.transcript ? `- What is said: ${o.dir}/transcript.txt\n` : '- No transcript (no speech found)\n'}${o.measures ? `- Measured pace:\n${o.measures}\n` : ''}${o.deep ? `- Measured style (${o.dir}/measure.md; reference frames in ${o.dir}/frames/):\n${o.deep}\n` : ''}
Read every contact sheet and the transcript${o.deep ? ', look at every reference frame, and use the measured numbers (they are estimates: correct them where the frames disagree)' : ''}. Then return ONLY a \`\`\`markdown block with these sections:
## At a glance (format, length, who it is for, the promise in one line)
## Structure (the opening and hook in the first 15 s, then each part with rough times, how it ends)
## Script and voice (sentence length, tone, how it asks questions, analogies, numbers and units; 3 short example lines in your own words that show the pattern)
## Look (palette, type, what fills the screen: footage, diagrams, 3D, text; how often the picture changes; motion)
## Essence, and what it is not (the 3-5 traits that make one frame read as this look; the 2 nearest looks it never becomes)
## Colour roles (each colour with its role; the one accent and its one meaning)
## Text sizes (px at 1080p per role: the big reading, labels, captions)
## Motion in numbers (shot lengths, how fast moves run in frame widths a second, how long readings hold, the longest still)
## Camera (each move it uses: what it expresses, with a number or limit)
## Sound (voice, music bed, sound effects; what lands on what; the mix: music under the voice; where silence goes), only as far as the transcript and measures show it
## Signature moments (2-4, each a timed recipe: the steps with seconds, from the candidates and the frames)
## Pitfalls (failure: fix, for borrowing this look)
## Do this on our channel (8-12 concrete rules to borrow)
## Do not copy (their words, characters, logos, music; anything that is theirs alone)
Describe; do not quote more than a few words of the video. Do not change any files.`;
