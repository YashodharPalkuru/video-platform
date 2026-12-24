/** Which template, format, style and host fit this video's story (src/templates/fit.ts): a suggestion, nothing is changed. */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {platformLibrary} from '../../../src/library/library';
import {platformRoot} from '../../../src/scaffold/channel';
import {loadStylesLenient} from '../../../src/styles/library';
import {suggestStyles, topicGuests} from '../../../src/styles/suggest';
import {channelChoices} from '../../../src/templates/defaults';
import {Fit, FIT_FILE, fitFromWords, fitPrompt, readFit, suggested, type FitParts} from '../../../src/templates/fit';
import {listTemplates} from '../../../src/templates/templates';
import {askerFor} from '../../ask';
import {viewerOf} from '../../story-context';
import type {Command} from '../command';

export const fit: Command = {
  name: 'fit',
  usage: ['vp explainer fit <slug>                     suggest the template, format, style and host that fit its topic, or its story once written'],
  run: async (c) => {
    const root = process.cwd(), platform = platformRoot(), read = (p: string) => (existsSync(p) ? readFileSync(p, 'utf8').trim() : '');
    // The title the owner picked at the Topic step says more than the brief it started from.
    const picked = (() => { try { return JSON.parse(read(c.f.picks)).topic?.title as string | undefined; } catch { return undefined; } })();
    const topic = `${read(c.f.brief) || c.slug.replace(/-/g, ' ')}${picked ? `\n\nThe owner picked this title: ${picked}` : ''}`, story = read(c.f.story);
    const shelf = {...platformLibrary(platform, root), templates: listTemplates(dirname(root), platform)};
    const styles = loadStylesLenient(platform).styles.filter((x) => !x.problems.length).map((x) => x.spec), channel = channelChoices(c.ch.explainer);
    let parts: FitParts | undefined, by = 'the words in it';
    try {
      const a = askerFor({job: 'quick', slug: c.slug, root, ch: c.ch, step: 'fit'});
      parts = readFit(await a.ask(fitPrompt({topic, ...(story ? {story} : {}), viewer: viewerOf(c.ch), channel, shelf, bestFor: (id) => styles.find((s) => s.id === id)?.bestFor ?? []}), {timeoutMs: 4 * 60_000}), shelf);
      if (parts) by = a.label; else console.log(`${a.label} did not answer with a suggestion: matched by words instead`);
    } catch (e) { console.log(`${(e as Error).message}: matched by words instead`); }
    if (!parts) { const text = `${topic}\n${story}`, base = suggestStyles(styles, {topic: text, current: channel.style}).base; parts = fitFromWords(base, topicGuests(styles, text, base[0]?.id), shelf.templates); }
    if (picked || story) delete parts.open;
    const out = Fit.parse({...parts, at: new Date().toISOString(), by, from: story ? 'story' : 'topic'});
    writeFileSync(join(c.f.dir, FIT_FILE), `${JSON.stringify(out, null, 2)}\n`);
    const line = (name: string, p?: {id: string; why: string}) => p && console.log(`${name.padEnd(9)} ${p.id.padEnd(18)} ${p.why}`);
    line('Template', out.template); line('Format', out.format); line('Style', out.style); line('Host', out.host);
    for (const g of out.guests) line('Guest', g);
    for (const k of ['template', 'format', 'style'] as const) for (const x of suggested(out, k).slice(1)) line(`or ${k}`, x);
  },
};
