/** Who talks, from the host library or a person's own recording, and where they sit in each shot. */
import {existsSync, rmSync} from 'node:fs';
import {CORNERS, hostProblems, KINDS, LAYOUTS, layoutOf, type Layout} from '../../../src/explainer/host';
import {loadHosts, loadPlans, useHost, usePlan} from '../../../src/explainer/host-library';
import {cutOut, cutOutIfNeeded} from '../../../src/explainer/host-cut-out';
import {readHost, useTake, writeHost} from '../../../src/explainer/host-take';
import {platformRoot} from '../../../src/scaffold/channel';
import {INTENT_IDS, type Intent} from '../../../src/styles/intents';
import {type Command, die} from '../command';

export const host: Command = {
  name: 'host',
  valued: ['use', 'plan', 'take', 'layout', 'corner', 'only', 'intent'],
  usage: [
    'vp explainer host <slug> [--use <name>]      who talks and where they sit (docs/explainer.md, The host): lists the hosts, or picks one.',
    '    [--plan <id>] where the host sits through the video, from the plans any host can use.',
    '    [--take <recording>] a person\'s recording becomes the narration and is laid over the shots.',
    '    [--layout corner|side|panel|full|front|close|hidden [--only <id,id> | --intent <intent,intent>]] [--corner bottom-left] [--off]',
    '    [--cut-out] cut the person out of their background again (done by itself when a shot is front or close).',
  ],
  run: async (c) => {
    const {arg, flag, slug, lang, f, shotList} = c;
    try {
      const list = (k: string) => arg(k)?.split(',').filter(Boolean), only = list('only'), intents = list('intent');
      if (arg('use')) {
        const all = loadHosts(platformRoot(), process.cwd()), pick = all.find((x) => x.name === arg('use'));
        if (!pick) return die(`no host ${arg('use')} (${all.map((x) => x.name).join(', ')})`);
        const r = useHost(f, pick);
        console.log(`ok the host is ${pick.title}${r.host?.voice ? `, with voice ${r.host.voice}` : ''}`);
        for (const n of r.needs) console.log(`  needs: ${n}`);
        if (!r.host) return;
      }
      if (arg('plan')) {
        const all = loadPlans(platformRoot()), p = all.find((x) => x.id === arg('plan'));
        if (!p) return die(`no plan ${arg('plan')} (${all.map((x) => x.id).join(', ')})`);
        usePlan(f, p);
        console.log(`ok where the host sits: ${p.title}`);
      }
      if (arg('take')) {
        const r = useTake(f, shotList(), arg('take')!, lang);
        console.log(`ok the recording is the narration: ${r.shots} shots, ${r.seconds.toFixed(1)} s`);
        for (const n of r.notes) console.log(`note: ${n}`);
        for (const m of r.missing) console.log(`  shot ${m.id}: only ${Math.round(m.share * 100)}% of its words were heard: "${m.line.slice(0, 60)}"`);
        for (const x of r.extra) console.log(`  ${x.from.toFixed(1)}-${x.to.toFixed(1)} s was said but is not in the script: "${x.text.slice(0, 80)}"`);
      }
      const h = readHost(f);
      if (flag('off')) {
        if (!h) die('this video has no host');
        rmSync(f.host);
        console.log(`${slug}: voice only again. The recording is still in ${f.dir}/host/ and is still the narration until another voice is made`);
        return;
      }
      if (!h) {
        if (arg('layout') || arg('corner')) die(`${slug} is voice only: pick a host first (--use <name>)`);
        console.log(`${slug} is voice only. Hosts:`);
        for (const x of loadHosts(platformRoot(), process.cwd())) console.log(`  ${x.name.padEnd(20)} ${x.title}: ${x.entry.summary}${KINDS[x.entry.kind].drawn || x.entry.kind === 'voice' ? '' : ' (not built yet)'}`);
        const plans = loadPlans(platformRoot());
        if (plans.length) console.log('Plans, where a host sits (--plan <id>):');
        for (const p of plans) console.log(`  ${p.id.padEnd(20)} ${p.title}: ${p.summary}`);
        return;
      }
      const layout = arg('layout'), corner = arg('corner');
      if (layout && !(layout in LAYOUTS)) die(`no layout ${layout} (${Object.keys(LAYOUTS).join(', ')})`);
      if (corner && !(CORNERS as readonly string[]).includes(corner)) die(`no corner ${corner} (${CORNERS.join(', ')})`);
      if (intents) { const bad = intents.filter((x) => !(INTENT_IDS as string[]).includes(x)); if (bad.length) die(`no intent ${bad.join(', ')} (${INTENT_IDS.join(', ')})`); if (!layout || only) die('--intent goes with --layout, without --only'); }
      if (!existsSync(f.shots)) { if (only) die('no shots yet: use --intent'); }
      const s = existsSync(f.shots) ? shotList() : undefined;
      if (only && s) { const bad = only.filter((id) => !s.shots.some((x) => x.id === id)); if (bad.length) die(`no shot ${bad.join(', ')}`); if (!layout) die('--only goes with --layout'); }
      if (layout && only) for (const id of only) h!.shots[id] = layout as Layout;
      else if (layout && intents) for (const x of intents) h!.intents[x as Intent] = layout as Layout;
      else if (layout) h!.layout = layout as Layout;
      if (corner) h!.corner = corner as typeof CORNERS[number];
      if (layout || corner) writeHost(f, h!);
      const cut = flag('cut-out') ? await cutOut(f) : await cutOutIfNeeded(f);
      if (cut) console.log(`ok cut out of the background: a person was found in ${Math.round(cut.seen * 100)}% of the recording`);
      if (!s) return;
      console.log(s.shots.map((x) => `  ${x.id.padEnd(8)} ${layoutOf(h!, x, s.shots)}`).join('\n'));
      for (const x of hostProblems(h!, s)) console.log(`  ${x}`);
    } catch (e) { die((e as Error).message); }
  },
};
