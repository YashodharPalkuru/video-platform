/**
 * The lead's helpers: research, story and critic, each on the agent Settings names for it (channel.yaml explainer.research
 * / story / critic). Any lead calls them the same way, `vp helper <job> <slug> "<ask>"`, and gets the answer as text;
 * helpers only read (research also searches the web), the lead writes the files. Browser-safe: prompt text only.
 */
export const HELPER_JOBS = ['research', 'story', 'critic'] as const;
export type HelperJob = typeof HELPER_JOBS[number];
export const isHelperJob = (x: string): x is HelperJob => (HELPER_JOBS as readonly string[]).includes(x);

const ROLE: Record<HelperJob, string> = {
  research: 'You are the research helper. Search the web, primary sources first. Answer with numbered facts, each with its source link, then a separate list of claims you could not verify. Open pages with your search and page tools, never with shell commands; when a search only gives a redirect link, name the site and page title beside it.',
  story: 'You are the story helper. Write what the lead asks (usually 3 scripts in different styles), following the skill\'s Story step and the channel\'s playbook. Answer with the scripts only.',
  critic: 'You are the critic. Judge what the lead points you at against the skill, the channel\'s playbook and lessons, and the owner\'s picks. Be specific: what is wrong, where, and the fix. Score 0-10 when asked. Do not rewrite it yourself.',
};

export const helperPrompt = (i: {job: HelperJob; slug: string; videosDir: string; platform: string; ask: string}) => [
  ROLE[i.job],
  `The video is "${i.slug}"; its folder is ${i.videosDir}/${i.slug}/ in this channel repo. Read what you need there, and the channel's CLAUDE.md, playbook/ and lessons/.`,
  `The skill the lead follows is ${i.platform.replace(/\/+$/, '')}/skills/video-explainer/SKILL.md: read the part for this job.`,
  'Only read: do not edit files or run commands that change anything. Your answer goes back to the lead as text.',
  `The lead asks: ${i.ask}`,
].join('\n\n');
