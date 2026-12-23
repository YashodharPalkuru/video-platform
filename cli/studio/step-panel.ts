/** The step panel: what one step holds now. */
import {existsSync} from 'node:fs';
import {auditLine, type AuditLoop} from '../../src/explainer/audit';
import {CHAT_STEPS, downstreamOf, STEP_FROM} from '../../src/explainer/progress';
import type {Short} from '../../src/explainer/shorts';
import type {Channel} from '../../src/schema/channel';
import type {StepDetail} from '../../src/studio/api-types';
import {at, files, firstChars, hasScenes, readJson} from './files';
import {HttpError} from './http';
import {railOf} from './rail';

const FULL = 60_000;

export const stepDetail = (root: string, ch: Channel, slug: string, id: string): StepDetail => {
  const f = files(root, ch, slug);
  const s = railOf(root, ch, slug).find((x) => x.id === id);
  if (!s) throw new HttpError(404, 'no such step');
  const name = (x: string) => CHAT_STEPS.find((y) => y.id === x)?.name ?? x;
  const shown = (x: string) => x !== 'scenes' || hasScenes(root, ch);
  const ex = (p: string) => existsSync(at(root, p));
  const shots: {line?: string; image?: string}[] = readJson(at(root, f.shots))?.shots ?? [];
  const look = readJson(at(root, f.look));
  const made = readJson(at(root, f.voiceJson));
  const d: StepDetail = {id, name: s.name, versions: readJson(at(root, `${f.dir}/picks-history.json`))?.[id] ?? [],
    from: STEP_FROM[id].filter(shown).map(name), feeds: Object.entries(STEP_FROM).filter(([k, v]) => v.includes(id) && shown(k)).map(([k]) => name(k)), redoes: downstreamOf(id, {scenes: hasScenes(root, ch)}).map(name)};
  const picked = readJson(at(root, f.picks))?.[id]?.title;
  const say = (t?: string) => { if (t) d.text = d.text ? `${d.text}\n\n${t}` : t; };
  if (picked) d.picked = picked;
  if (s.detail && s.stale) say(s.detail);
  if (id === 'topic') say(firstChars(at(root, f.brief), FULL));
  if (id === 'facts') say(firstChars(at(root, f.facts), FULL));
  if (id === 'hook') say(firstChars(at(root, f.hook), FULL));
  if (id === 'story') say(firstChars(at(root, f.story), FULL));
  if (id === 'shots' && shots.length) say(`**${shots.length} shots**\n\n${shots.map((x, k) => `${k + 1}. ${(x.line ?? '').replace(/\s+/g, ' ')}${x.image ? ` _(${x.image.replace(/^images\//, '')})_` : ''}`).join('\n')}`);
  if (id === 'voice' && ex(f.voice)) { d.audio = f.voice; if (made?.chars) say(`Made for ${made.chars.toLocaleString('en')} characters of script.`); }
  if (id === 'look' && look?.style && ex(`${f.dir}/${look.style}`)) d.image = `${f.dir}/${look.style}`;
  if (id === 'images') d.images = [...new Set(shots.map((x) => x.image).filter((x): x is string => !!x && ex(`${f.dir}/${x}`)))].map((x) => `${f.dir}/${x}`);
  if ((id === 'build' || id === 'review') && (ex(f.video) || ex(f.draft))) d.video = ex(f.video) ? f.video : f.draft;
  if (id === 'music' && ex(f.music)) {
    const mj = readJson(at(root, f.music));
    if (mj?.file && existsSync(at(root, mj.file))) d.audio = mj.file;
    say([mj?.title && `**${mj.title}**`, mj?.source && `From: ${mj.source}${mj.url ? ` (${mj.url})` : ''}`, mj?.licence && `Licence: ${mj.licence}`, mj?.credit && `Credit in the description: ${mj.credit}`].filter(Boolean).join('\n\n'));
  }
  if (id === 'audit' && ex(f.auditLoop)) {
    const l = readJson(at(root, f.auditLoop)) as AuditLoop | undefined;
    if (l?.rounds.length) {
      const keys = [...new Set(l.rounds.flatMap((r) => Object.keys(r.scores)))].filter((k) => k !== 'overall');
      say([`${l.loops} loop${l.loops > 1 ? 's' : ''} asked · ${auditLine(l, false)}`,
        `| | ${l.rounds.map((r) => `Round ${r.round}`).join(' | ')} |\n|---|${l.rounds.map(() => '---').join('|')}|\n| **overall** | ${l.rounds.map((r) => r.overall ?? '–').join(' | ')} |\n${keys.map((k) => `| ${k} | ${l.rounds.map((r) => r.scores[k] ?? '–').join(' | ')} |`).join('\n')}`,
        ...l.rounds.flatMap((r) => r.reports.slice(0, 1).map((p) => `**Round ${r.round}, auditor A:**\n\n${firstChars(at(root, `${f.dir}/${p}`), 6000) ?? ''}`))].join('\n\n'));
    } else if (l) say(auditLine(l, false));
    if (l?.rounds.length) d.rounds = l.rounds.map((r) => ({round: r.round, ...(ex(f.auditVideo(r.round)) ? {video: f.auditVideo(r.round)} : {}), ...(r.overall !== undefined ? {overall: r.overall} : {}),
      ...(firstChars(at(root, `${f.dir}/audit/round-${r.round}/fixes.md`), 4000) ? {fixes: firstChars(at(root, `${f.dir}/audit/round-${r.round}/fixes.md`), 4000)} : {}), ...(r.round > l.loops ? {last: true} : {})}));
  }
  if (id === 'publish') say(firstChars(at(root, f.pack), FULL));
  if (id === 'shorts') {
    const cuts: Partial<Short>[] = readJson(at(root, f.cuts))?.cuts ?? [];
    if (cuts.length) say(`**${cuts.length} Shorts**\n\n${cuts.map((x) => `- **${x.title ?? x.id}** (${x.script ? 'its own script' : 'cut from the video'})${x.question ? `\n  - Asks: ${x.question}` : ''}${x.answer ? `\n  - Answers: ${x.answer}` : ''}`).join('\n')}`);
    d.videos = cuts.map((x) => f.short(String(x.id))).filter(ex);
  }
  if (!d.text && !d.audio && !d.image && !d.video && !d.images?.length && !d.videos?.length) say(s.state === 'done' ? (s.detail ?? 'Done') : 'Not made yet.');
  return d;
};
