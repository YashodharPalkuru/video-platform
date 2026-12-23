/** The video's style and format, from templates/. */
import {copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {platformRoot} from '../../../src/scaffold/channel';
import {ensureScenes, scenesDir} from '../../../src/scaffold/scenes';
import {styleIdOf} from '../../../src/styles/aliases';
import type {Intent} from '../../../src/styles/intents';
import {auditStyles, loadFormats, loadStyles, rankStyles, STYLE_LESSONS, styleQuality} from '../../../src/styles/library';
import {Format, type Style} from '../../../src/styles/spec';
import {suggestStyles, suggestionLines} from '../../../src/styles/suggest';
import {type Command, die, readJson} from '../command';

/** `style` and `format` are one job: list the library, or copy one's two files into the video. */
const pick: Command['run'] = (c) => {
  const {arg, flag, ch, slug, f, channelStyle} = c;
  // Every video is a STYLE (templates/styles/<id>: style.json + style.md, and for code-drawn styles a drawing kit and
  // a Remotion project) times a FORMAT (templates/formats/<id>: format.json + format.md). Picking one copies its two
  // files into the video. `format --use comic|painted` (from before styles existed) picks that style.
  const styles = loadStyles(platformRoot()), formats = loadFormats(platformRoot());
  const use = arg('use') && styleIdOf(arg('use')!);
  const kind = c.sub === 'style' || (use && !formats.some((x) => x.id === use) && styles.some((x) => x.id === use)) ? 'style' : 'format';
  const curOf = (p: string) => { try { return readJson(p).id as string; } catch { return undefined; } };
  if (kind === 'style' && flag('suggest')) {
    // Which style fits this video: the topic (brief.md, the picked topic) and, once there is one, the shot list.
    const picks = (() => { try { return readJson(f.picks) as {topic?: {title?: string}}; } catch { return {}; } })();
    const brief = existsSync(f.brief) ? readFileSync(f.brief, 'utf8') : '';
    const topic = [picks.topic?.title, brief.slice(0, 2000)].filter(Boolean).join('\n') || slug.replace(/-/g, ' ');
    const shots = existsSync(f.shots) ? (readJson(f.shots).shots as {id: string; line: string; intent?: Intent}[]).map((s) => ({id: s.id, line: s.line, intent: s.intent})) : undefined;
    const fmt = (() => { try { return Format.parse(readJson(f.format)); } catch { return formats.find((x) => x.id === 'explainer')?.spec; } })();
    const specs = styles.map((x) => x.spec);
    console.log(`${slug}: ${shots ? `topic and ${shots.length} shots` : 'topic only (no shots.json yet)'}${curOf(f.style) ? `; base style now ${curOf(f.style)}` : ''}\n`);
    if (channelStyle?.main || channelStyle?.guests.length) console.log(`This channel: main style ${channelStyle.main ?? 'not set'}; guests ${channelStyle.guests.join(', ') || 'any'} (channel settings, Style)\n`);
    console.log(suggestionLines(specs, suggestStyles(specs, {topic, shots, format: fmt, current: curOf(f.style) ?? channelStyle?.main, guests: channelStyle?.guests, quality: styleQuality(auditStyles(styles))})).join('\n'));
    if (existsSync(join(platformRoot(), STYLE_LESSONS))) console.log(`\nLessons from earlier videos: ${join(platformRoot(), STYLE_LESSONS)} (read it before the owner picks).`);
    console.log(`\nPick one: vp explainer style ${slug} --use <id>; a guest is "style": "<id>" on that shot in shots.json.`);
    return;
  }
  if (!use) {
    const cur = curOf(kind === 'style' ? f.style : f.format);
    if (kind === 'style') {
      // best first: ready styles by score, then drafts, each with its score
      const quality = styleQuality(auditStyles(styles));
      for (const x of rankStyles(styles, quality)) console.log(`${x.id === cur ? '*' : ' '} ${x.id.padEnd(18)} ${(quality[x.id]?.score ?? 0).toFixed(1)}${quality[x.id]?.status === 'ready' ? '       ' : ' draft '}${x.spec.title}: ${x.spec.summary}`);
    } else for (const x of formats) console.log(`${x.id === cur ? '*' : ' '} ${x.id.padEnd(10)} ${x.spec.title}: ${x.spec.summary}`);
    if (!cur) console.log(`\n(no ${kind} picked for this video: vp explainer ${kind} <slug> --use <id>)`);
    return;
  }
  const entry = (kind === 'style' ? styles : formats).find((x) => x.id === use) ?? die(`no ${kind} ${use} (${kind}s: ${(kind === 'style' ? styles : formats).map((x) => x.id).join(', ')})`);
  if (entry.problems.length) die(entry.problems.join('\n'));
  mkdirSync(f.dir, {recursive: true});
  const json = kind === 'style' ? f.style : f.format, rules = kind === 'style' ? f.styleRules : f.formatRules;
  writeFileSync(json, JSON.stringify(entry.spec, null, 2) + '\n');
  copyFileSync(join(entry.dir, `${kind}.md`), rules);
  const skip = entry.spec.skip;
  console.log(`${slug}: ${kind} ${entry.spec.title}${skip.length ? ` (skips ${skip.join(', ')})` : ''}; rules in ${rules}`);
  if (kind === 'style') {
    if (!(entry.spec as Style).uses.includes('video')) console.log(`note: ${entry.spec.title} is made for ${(entry.spec as Style).uses.join(' and ')} shots, not a whole video. Tell the owner, and offer a base style with this one as a guest (vp explainer style ${slug} --suggest)`);
    // A video picked before styles existed holds the style in format.json: give it the default format instead.
    const old = curOf(f.format);
    if ((!old || styles.some((x) => x.id === old)) && formats.some((x) => x.id === 'explainer')) {
      const ex = formats.find((x) => x.id === 'explainer')!;
      writeFileSync(f.format, JSON.stringify(ex.spec, null, 2) + '\n');
      copyFileSync(join(ex.dir, 'format.md'), f.formatRules);
      console.log(`${slug}: format ${ex.spec.title}; rules in ${f.formatRules}`);
    }
    const st = entry.spec as Style;
    if (st.scenes && existsSync(join(entry.dir, 'kit'))) {
      const proj = scenesDir(process.cwd(), ch);
      // The kit is the platform's: copied in when missing, refreshed with --update. Channel pieces go in their own
      // files. A channel set up before styles existed keeps its kit in src/formats/<id>: refresh it there.
      const legacy = join(proj, 'src', 'formats', use), kit = existsSync(legacy) ? legacy : join(proj, 'src', 'styles', use);
      const freshKit = !existsSync(kit) || flag('update');
      // The project (the style's own when there is none), its packages and Remotion's browser, in one place.
      try { ensureScenes(proj, {platform: platformRoot(), template: join(entry.dir, 'project')}); } catch (e) { die((e as Error).message); }
      if (freshKit) {
        cpSync(join(entry.dir, 'kit'), kit, {recursive: true});
        console.log(`${flag('update') ? 'updated' : 'added'} the ${entry.spec.title} kit in ${relative(process.cwd(), kit)}/`);
      }
      if (kit === legacy) writeFileSync(rules, readFileSync(rules, 'utf8').replaceAll(`styles/${use}`, `formats/${use}`));
    }
  }
};

export const style: Command = {
  name: 'style',
  valued: ['use'],
  usage: [
    'vp explainer style <slug> [--use <id>] [--update] [--suggest] the styles (templates/styles): list, or pick one for this video',
  ],
  run: pick,
};
export const format: Command = {
  name: 'format',
  valued: ['use'],
  usage: [
    'vp explainer format <slug> [--use <id>]     the formats (templates/formats): list, or pick one for this video',
  ],
  run: pick,
};
