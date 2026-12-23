/**
 * Step prompts the harness gives an engine. Each says what to do with the harness tools only, and when to stop.
 * The prompt is the same for every engine: that is the point of the P0 check.
 */
/** video_read's name for the bible of the video's series (it lives outside the video folder). */
export const SERIES_BIBLE = 'series-bible';
export type StepId = 'smoke' | 'topic' | 'facts' | 'hook' | 'story' | 'shots' | 'look' | 'scenes' | 'review' | 'publish' | 'shorts' | 'topic-to-shots';
/** The video-explainer step each harness step follows (skill tool), so engines get the studio's own instructions. */
export const SKILL_STEP: Partial<Record<StepId, string>> = {topic: 'Topic', look: 'Look', scenes: '3D', review: 'Review', facts: 'Facts', hook: 'Hook', story: 'Story', shots: 'Shots', publish: 'Publish', shorts: 'Shorts'};
export const STEPS: Record<StepId, string> = {
  smoke: 'Engine check, no creative work: call shot_cards with intent reveal and shot_card for its first card, then video_write notes.md with two lines: the next step video_status names, and the first reveal card\'s id.',
  topic: 'Propose topics for the Topic step as the skill says: use the channel\'s rules and past videos, and the research helper (helper tool, job research) for what is true and new. Find 6, write each as the title a viewer would see, and rank the titles with the contest tool (kind title). Write topic-drafts.md: the best 3, each with its title, its puzzle in one line, why this channel\'s viewer would click, and the one number or fact it turns on with its source. Your recommendation goes in notes.md. Do NOT write brief.md.',
  facts: 'Do the Facts step as the skill says: the research helper (helper tool, job research, out facts-draft.md), check each fact\'s source, then video_write facts.md with numbered facts and their links. Unverified claims go in a separate list.',
  hook: 'Do the Hook step as the skill says. Read brief.md and facts.md. Write 8 openings for this video to hook-drafts.md, each as "## <title>", one line "Why: <why it works>", then only the spoken words: at most 30 seconds, each built on a different idea (a contradiction with its numbers, a wrong guess everyone makes, an object doing something impossible, a cost, a question the viewer has had, a person at a moment...). Every number comes from facts.md. Then call contest with kind hook: it checks them and judges them blind. Fix or replace what it leaves out and run it once more only if fewer than 3 are left. If it cannot run, go on without it and say so in notes.md. In notes.md say which one you recommend: the winner, unless you can say in one line why the judge is wrong. Do NOT write hook.md: the owner picks.',
  story: 'Do the Story step as the skill says: 3 scripts (the helper tool, job story, may draft them), opening with hook.md word for word when it exists (the owner picked it), every number checked against facts.md.',
  shots: 'Do the Shots step as the skill says: shot lists for story.md from the shot cards (shot_cards, shot_card) and the style (style_list, library_scenes). Hold every shot that names a card to the rules video_check uses: a card made as a scene needs a "scene" name, unique per shot; the shot\'s words fit the card\'s length (about 2.5 words a second); at most maxPerVideo uses, never the same card twice in a row; the intent is one the card serves. A shot no card fits leaves card out.',
  look: 'Propose the looks for the Look step as the skill says; paint nothing. Read shots.json. Write look-drafts.json: {"looks": [{"name" (lowercase words with hyphens), "title", "prompt", "reveal" (optional prompt for the inside view), "why"}]} with 3 looks for the opening shot that differ in more than colour and stay inside the style. Each prompt names the subject, medium, light, ground and framing. Your recommendation goes in notes.md. Do NOT write look.json.',
  scenes: 'Plan the scenes for the 3D step as the skill says; write no code. Read shots.json and voice/shot-times.json, and look for a ready scene first (library_scenes). Write scenes-drafts.md: for every shot that needs a scene its id, seconds, library scene or new, what is on screen, and what moves on which spoken word, so nothing stands still for more than 2 seconds. Say what the shots share (objects, colours, label style) so they read as one film. Name any shot that is better without a scene.',
  review: 'Review the built video before the owner does. Call qa, then image_view with file sheet (16 frames of the final video, in order), and read story.md, shots.json and voice/shot-times.json. Write review-drafts.md: a verdict in 2 lines; what works; what the format asks for and the video does not have; then at most 3 fixes, most important first, each with the time, the shot id, what is wrong as the viewer sees it, and the change you would make. Judge only what you saw or qa measured; if the pictures could not be opened, say so. If nothing needs fixing, say approve as is. Change no other file.',
  publish: 'Do the words of the Publish step as the skill says, not its pictures or its publish card. Read story.md, facts.md, shots.json, voice/shot-times.json (chapter times) and music.json (the music credit) if they exist. Write publish-drafts.md: "## Titles" with 3 titles under 70 characters, each with one line on why it works (write 8 the video keeps true, rank them with the contest tool, kind title, and keep the best 3; if it fails, choose them yourself and say so in notes.md); "## Description" (what the viewer gets in the first two lines, chapters only when the video is over 2 minutes, sources from facts.md, the music credit only when music.json names a track: viewers read this, so no notes like "No music"); "## Tags"; "## Thumbnails" with 3 image prompts, one bold picture each, no text in the picture unless the channel says so. Promise nothing the video does not show. Put your recommended title in notes.md. Do NOT write publish/pack.md.',
  shorts: 'Write the Shorts for the Shorts step as the skill says; do not cut, voice or render anything. Read story.md, facts.md, shots.json and voice/shot-times.json. Write shorts-drafts.json: {"cuts": [...]} with up to 3 Shorts in the skill\'s format ("script" for new words, "parts" for pieces of the video; always "question" and "answer"), each with a "why" for the owner, and fewer when the video has fewer questions worth a Short of their own. Run shorts_check with drafts true and fix every problem it names, then run it once with judge true: fix a Short a stranger does not get, check once more without judge, and do not judge again. Say which one you would post first in notes.md. Do NOT write shorts/cuts.json.',
  'topic-to-shots': 'Take this video from its brief to a checked shot list: Facts, then Story, then Shots, each as skill video-explainer says for that step (call skill for each).',
};
export const isStep = (x: string): x is StepId => x in STEPS;

/**
 * Who makes the taste picks. 'owner' (the studio): write the options and a recommendation, never the picked file, so the
 * owner picks in the studio as today. 'agent' (bench): pick the option you recommend yourself and say why.
 */
export type Picks = 'owner' | 'agent';
const PICK: Record<'story' | 'shots', Record<Picks, string>> = {
  story: {owner: 'Write the 3 scripts to story-drafts.md, each as "## <title>", one line "Why: <why it works>", then only the spoken words. Run story_check with drafts true and fix every problem it names (advice is yours to weigh), so any option can be picked. Then run it once with judge true: it reads each script against the format\'s story rules. Fix what is missing where you agree, check once more without judge, and do not judge again. Write your recommendation in notes.md. Do NOT write story.md: the owner picks.',
    agent: 'Write story.md with the best one, run story_check and fix every problem it names, run it once with judge true and fix what you agree is missing, and say why you chose it in notes.md.'},
  shots: {owner: 'Write the 3 shot lists to shots-drafts.json as {"options": [{"title", "why", "shots": [...]}]} and your recommendation in notes.md. Run video_check with drafts true and fix every problem it names, so any option the owner picks can be built. Do NOT write shots.json: the owner picks.',
    agent: 'Write the best one to shots.json, run video_check and fix every failure it names, and say why in notes.md.'},
};

/**
 * What a step must leave in the video folder: a run that ends without writing these did not do the step, whatever its
 * exit code says. notes.md is left out: a recommendation may also come in the drafts.
 */
export const stepOutputs = (step: StepId, picks: Picks = 'agent'): string[] => {
  const owner = picks === 'owner';
  switch (step) {
    case 'smoke': return ['notes.md'];
    case 'topic': return ['topic-drafts.md'];
    case 'facts': return ['facts.md'];
    case 'hook': return ['hook-drafts.md'];
    case 'story': return [owner ? 'story-drafts.md' : 'story.md'];
    case 'shots': return [owner ? 'shots-drafts.json' : 'shots.json'];
    case 'look': return ['look-drafts.json'];
    case 'scenes': return ['scenes-drafts.md'];
    case 'review': return ['review-drafts.md'];
    case 'publish': return ['publish-drafts.md'];
    case 'shorts': return ['shorts-drafts.json'];
    case 'topic-to-shots': return ['facts.md', 'story.md', 'shots.json'];
  }
};

/** What else shapes this video, read before the work: its template, its series' bible, and what the owner asked for. */
export type StepContext = {/** The rule files the video has: style.md, format.md. */ rules?: string[]; template?: boolean; series?: boolean; note?: string; /** Why an earlier try at this step did not count. */ again?: string; /** The channel's other videos, by title: a new topic must not repeat one. */ made?: string[]; /** The main and guest styles: the template's when the video has one, else the channel's. */ style?: {main?: string; guests: string[]}};

const RULES: Record<string, string> = {'style.md': 'a style (how it looks, moves and sounds)', 'format.md': 'a format (its sections, length, pace and what it must have)'};
/** The steps whose work the style and the format shape. */
const RULED = new Set<StepId>(['hook', 'story', 'shots', 'look', 'scenes', 'review', 'publish', 'shorts', 'topic-to-shots']);

/** Steps that can stop for the owner's pick; topic-to-shots runs through every pick, so it is agent-only. */
export const ownerPickable = (step: StepId) => step !== 'topic-to-shots';

export const stepPrompt = (step: StepId, slug: string, picks: Picks = 'agent', ctx: StepContext = {}): string => {
  if (picks === 'owner' && !ownerPickable(step)) throw new Error(`${step} makes every pick itself: run facts, story and shots one at a time for the owner to pick`);
  return [
  `You are working on the video "${slug}" in a YouTube channel. Use ONLY the tools of the "vp" MCP server; do not run shell commands.`,
  `First call channel_lessons with slug "${slug}" and video_status, and video_read brief.md. The channel\'s rules win over your defaults.`,
  ...(SKILL_STEP[step] ? [`Then call skill with name "video-explainer" and step "${SKILL_STEP[step]}", and follow it.`] : []),
  ...(ctx.rules?.length && RULED.has(step) ? [`This video has ${ctx.rules.map((x) => RULES[x]).join(' and ')}: video_read ${ctx.rules.join(' and ')} before the work and follow ${ctx.rules.length > 1 ? 'them' : 'it'}. Where the skill differs, ${ctx.rules.length > 1 ? 'they win' : 'it wins'}; a length or anything else the owner asked for in brief.md wins over both.`] : []),
  ...(ctx.template ? ['This video follows a template: video_read template.md before the work and keep its format, look, voice, pacing, structure and rules. What its header names (format, style, guests, host and its plan, voice, music) is decided: offer no other.'] : []),
  ...(ctx.series ? [`This video is part of a series: video_read ${SERIES_BIBLE} before the work and keep it true (hero, format, recurring elements, rules, the story so far). Where it differs from the template, the series wins.`] : []),
  ...(ctx.style ? [`${ctx.style.main ? `${ctx.template ? 'This video\'s' : 'The channel\'s'} main style is ${ctx.style.main}; the video's own style.json wins when there is one. ` : ''}${ctx.style.guests.length ? `Guest styles for single shots come from: ${ctx.style.guests.join(', ')}. ` : ''}A style the owner already put on a shot stays.`] : []),
  STEPS[step],
  ...(step === 'topic' && ctx.made?.length ? [`The channel already has these videos; do not propose one of them again, or the same puzzle under another name: ${ctx.made.map((t) => `"${t}"`).join(', ')}.`] : []),
  ...(step === 'hook' || step === 'story' ? ['When channel_lessons shows where viewers left earlier videos, use it: say in notes.md, in one line, what you did differently because of it. Few views are a hint, not a rule, and the owner\'s own words win over it.'] : []),
  ...(ctx.note ? [`The owner asked for this, and it comes before your own taste: "${ctx.note}". If an earlier draft of this step is in the folder, read it first, keep what the owner did not question, and change what they asked for.`] : []),
  ...(ctx.again ? [`An earlier try at this step ended too soon: ${ctx.again}. Read what it left in the video folder (drafts, notes.md), go on from there, and write the file before you stop.`] : []),
  ...(step === 'story' || step === 'shots' ? [PICK[step][picks]] : step === 'topic-to-shots' ? ['Where the skill says the owner picks, pick the option you would recommend and write why in notes.md.'] : []),
  'The owner reads titles, reasons and notes: plain words only, never scene or shot ids, card names or file names.',
  'Never spend money, publish or edit picks.json. When the step is done, or a tool fails twice in a row, stop and say what you did and what is left.',
  ].join('\n');
};
