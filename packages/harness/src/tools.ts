/**
 * The vp commands an agent may call, as typed tools. Each one says how risky it is and how it maps to a `vp` command
 * line. Nothing here spends money or publishes: those stay on the owner's click in the studio, and vp itself refuses
 * them in an agent run (VP_AGENT_RUN). File tools read and write only inside the video folder, never picks.json.
 */
import {z} from 'zod';
import {LEVELS} from './memory';

export type Risk = 'read' | 'write';
export type ToolDef = {
  name: string;
  description: string;
  risk: Risk;
  input: z.ZodRawShape;
  /** The vp arguments, or a file action handled by the server. */
  vp?: (a: Record<string, any>) => string[];
  file?: 'read' | 'write' | 'lessons' | 'skill' | 'image';
  /** Handled by the server with the store (server.ts custom). */
  custom?: 'vp_run' | 'job_start' | 'job_status' | 'request_approval' | 'memory_recall' | 'memory_propose';
};

const slug = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'a video slug: lowercase letters, digits, hyphens').describe('the video slug, a folder under the channel\'s videos folder');
const opt = (flag: string, v: unknown) => (v === undefined || v === '' ? [] : [flag, String(v)]);

/** Files an agent may write in a video folder. picks.json is the owner's: never. */
export const WRITABLE = ['brief.md', 'facts.md', 'facts-draft.md', 'hook.md', 'hook-drafts.md', 'story.md', 'story-drafts.md', 'shots.json', 'shots-drafts.json', 'look.json', 'topic-drafts.md', 'look-drafts.json', 'scenes-drafts.md', 'review-drafts.md', 'publish-drafts.md', 'shorts-drafts.json', 'notes.md'] as const;

export const TOOLS: ToolDef[] = [
  {name: 'video_status', risk: 'read', description: 'Which explainer steps of a video are done and which is next.',
    input: {slug}, vp: (a) => ['explainer', 'status', a.slug]},
  {name: 'video_check', risk: 'read', description: 'Check the shot list against its cards, the style and the format; with drafts true, every option in shots-drafts.json.',
    input: {slug, drafts: z.boolean().optional()}, vp: (a) => ['explainer', 'check', a.slug, ...(a.drafts ? ['--drafts'] : [])]},
  {name: 'story_check', risk: 'read', description: 'Check story.md, or with drafts true every script in story-drafts.md: each number against facts.md, the opening, the ending, turns, length, words copied from example videos. No model, takes a second. With judge true the critic also reads each script against the format\'s story rules and says what is missing and where viewers may leave (about a minute): run it once the first check is clean.',
    input: {slug, drafts: z.boolean().optional(), judge: z.boolean().optional()}, vp: (a) => ['explainer', 'check', a.slug, '--story', ...(a.drafts ? ['--drafts'] : []), ...(a.judge ? ['--judge'] : [])]},
  {name: 'shorts_check', risk: 'read', description: 'Check every Short in shorts-drafts.json (drafts true) or shorts/cuts.json: it opens cold, asks its question, says the answer, never stops inside a sentence, points at nothing outside itself. No model, takes a second. With judge true the critic also reads each one as a stranger who never saw the video (about a minute): run it once the first check is clean.',
    input: {slug, drafts: z.boolean().optional(), judge: z.boolean().optional()}, vp: (a) => ['explainer', 'check', a.slug, '--shorts', ...(a.drafts ? ['--drafts'] : []), ...(a.judge ? ['--judge'] : [])]},
  {name: 'contest', risk: 'read', description: 'Blind contest: kind hook judges every "## <title>" in hook-drafts.md, kind title the options you give. Two at a time, both orders, by the critic\'s model. Best first; takes a minute or two. It orders, the owner picks.',
    input: {slug, kind: z.enum(['hook', 'title']), options: z.array(z.string().min(3)).min(2).max(12).optional().describe('titles only')}, vp: (a) => ['contest', a.slug, a.kind, ...((a.options ?? []) as string[]).flatMap((o) => ['--option', o])]},
  {name: 'step_keep', risk: 'write', description: 'A step video_status asks to look at (something it was made from changed after it) is still fine: keep it. Only after reading both files.',
    input: {slug, step: z.string().regex(/^[a-z]+$/)}, vp: (a) => ['explainer', 'keep', a.slug, a.step]},
  {name: 'style_list', risk: 'read', description: 'List the styles a video can use, with the current one marked.',
    input: {slug}, vp: (a) => ['explainer', 'style', a.slug]},
  {name: 'style_suggest', risk: 'read', description: 'Rank the styles for this video\'s topic; once shots exist, propose guest scenes.',
    input: {slug}, vp: (a) => ['explainer', 'style', a.slug, '--suggest']},
  {name: 'shot_cards', risk: 'read', description: 'The shot card library, optionally only cards for one shot intent.',
    input: {intent: z.string().optional().describe('a shot intent: establish, focus, reveal, context, cause, compare, count, punchline, breath or section')}, vp: (a) => ['shots', 'list', ...opt('--intent', a.intent)]},
  {name: 'shot_card', risk: 'read', description: 'One shot card: steps, length, beat hits, kit pieces, pitfalls.',
    input: {id: z.string().min(1)}, vp: (a) => ['shots', 'show', a.id]},
  {name: 'library_scenes', risk: 'read', description: 'The video kit\'s library scenes for a style: what each fits, its intents, length and props.',
    input: {style: z.string().optional(), intent: z.string().optional()}, vp: (a) => ['scenes', 'list', ...(a.style ? [a.style] : []), ...opt('--intent', a.intent)]},
  {name: 'voices_list', risk: 'read', description: 'Narrator voices for a language: the platform catalogue and the channel\'s own. Free.',
    input: {lang: z.string().default('en')}, vp: (a) => ['voices', 'list', '--lang', a.lang]},
  {name: 'helper', risk: 'read', description: 'Ask the research, story or critic helper (the model Settings names for that job). Prints its answer; with out, also saves it in the video folder.',
    input: {job: z.enum(['research', 'story', 'critic']), slug, ask: z.string().min(3), out: z.enum(['facts-draft.md', 'story-drafts.md']).optional()},
    vp: (a) => ['helper', a.job, a.slug, a.ask, ...opt('--out', a.out)]},
  {name: 'qa', risk: 'read', description: 'Automatic checks of a render: spec, blank or frozen frames, sound, captions, text.',
    input: {slug, draft: z.boolean().optional()}, vp: (a) => ['qa', a.slug, ...(a.draft ? ['--draft'] : [])]},
  {name: 'video_read', risk: 'read', description: 'Read a text file in the video folder (brief.md, facts.md, story.md, shots.json, picks.json...), or file "series-bible" for the bible of the series it belongs to.',
    input: {slug, file: z.string().min(1)}, file: 'read'},
  {name: 'image_view', risk: 'read', description: 'Look at a picture of the video: an image in the video folder (e.g. images/spoon.png), or file "sheet" for the contact sheet of the last build (16 frames in order).',
    input: {slug, file: z.string().min(1)}, file: 'image'},
  {name: 'video_write', risk: 'write', description: `Write a file in the video folder. Allowed: ${WRITABLE.join(', ')}. Never picks.json.`,
    input: {slug, file: z.enum(WRITABLE), text: z.string()}, file: 'write'},
  {name: 'skill', risk: 'read', description: 'The platform\'s instructions for a kind of work (the same skill the studio\'s lead reads), e.g. name video-explainer with step Facts, Story or Shots for just that step. Follow it; where it says to run `vp ...`, use the matching tool or vp_run.',
    input: {name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).describe('skill name, e.g. video-explainer'), step: z.string().max(40).optional().describe('only this step of the skill, e.g. Facts')}, file: 'skill'},
  {name: 'channel_lessons', risk: 'read', description: 'The channel\'s memory: CLAUDE.md, playbook/, lessons/, the lessons in use (this video\'s, the channel\'s, every channel\'s: the higher one wins) what the owner picked before and where viewers left earlier videos, as one text. Read it first.',
    input: {slug: slug.optional().describe('the video you work on, so its own lessons are included')}, file: 'lessons'},
  {name: 'vp_run', risk: 'write', description: 'Run any other vp command the policy lets an agent run (read or local write). Long commands must go through job_start, paid or outward ones through request_approval; the answer says which.',
    input: {argv: z.array(z.string()).min(1).describe('the vp arguments without "vp", e.g. ["pace", "my-video"]')}, custom: 'vp_run'},
  {name: 'job_start', risk: 'write', description: 'Queue a long vp command (explainer images, opening, build, shorts, audit...) as a durable job. Returns its id at once; the same command already queued returns that job. where: cloud sends it to a cloud worker with the video folder (renders); mac keeps it on the Mac (painting with signed-in apps).',
    input: {argv: z.array(z.string()).min(1), where: z.enum(['any', 'mac', 'cloud']).optional()}, custom: 'job_start'},
  {name: 'job_status', risk: 'read', description: 'A job\'s state and the end of its output, or the latest jobs when no id is given.',
    input: {id: z.string().optional()}, custom: 'job_status'},
  {name: 'request_approval', risk: 'write', description: 'Ask the owner to run a paid or outward vp command (voice --confirm, publish --upload...). Files it in the approvals inbox; then stop and tell the owner.',
    input: {argv: z.array(z.string()).min(1), reason: z.string().min(5).describe('why, and what it costs if you know')}, custom: 'request_approval'},
  {name: 'memory_recall', risk: 'read', description: 'Search the lessons in use (this video\'s, the channel\'s, every channel\'s) by words or tags.',
    input: {slug: slug.optional(), query: z.string().optional(), tags: z.array(z.string()).optional()}, custom: 'memory_recall'},
  {name: 'memory_propose', risk: 'write', description: 'Keep what the owner taught you. About this video only: level video, it counts at once. A rule for future videos: level channel, or platform when it fits every channel; those count once the owner approves.',
    input: {level: z.enum(LEVELS).optional().describe('video: about this video only, counts at once; channel (default): every video of this channel; platform: every channel. The last two wait for the owner'), slug: slug.optional().describe('the video, for level video'), text: z.string().min(8), source: z.string().min(1).describe('the video slug or what it came from'), tags: z.array(z.string()).optional(), why: z.string().optional(), expiresDays: z.number().int().positive().optional()}, custom: 'memory_propose'},
];
