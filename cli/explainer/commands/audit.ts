/** One round of the blind audit. */
import {spawn, spawnSync} from 'node:child_process';
import {constants as fsConstants, copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {type AgentId, parseModelRef} from '../../../src/agents';
import {markSelf} from '../../../src/agents/lineage';
import {agentBin} from '../../../src/agents/setup';
import {type AuditLoop, auditorBrief, belowTarget, panelScores, sampleEvery} from '../../../src/explainer/audit';
import {appendCostEntry} from '../../../src/ledger/store';
import {platformRoot} from '../../../src/scaffold/channel';
import {claudeEnv} from '../../../src/studio/claude';
import {agentOnce} from '../../../src/studio/onboard';
import {loadFormats} from '../../../src/styles/library';
import {type Command, die, readJson} from '../command';
import {idOf} from '../video';

export const audit: Command = {
  name: 'audit',
  valued: ['round'],
  usage: [
    'vp explainer audit <slug> [--round N]       blind audit of the built video: frames + sheets, 3 fresh Claude auditors (your plan), medians',
  ],
  run: async (c) => {
    const {arg, ch, slug, lang, f, ledger, shotList} = c;
    // One round of the blind audit: sampled frames and sheets of the final video, then fresh auditors (no other context).
    markSelf();
    if (!existsSync(f.video)) die(`no final video yet (${f.video}): build it first`);
    const s = shotList();
    const round = Number(arg('round') ?? 1);
    if (!Number.isInteger(round) || round < 1 || round > 20) die('--round 1-20');
    const dir = resolve(f.dir, 'audit', `round-${round}`), frames = join(dir, 'frames');
    const panel = Math.min(5, Math.max(1, Number((ch as {standard?: {audit?: {panel?: number}}}).standard?.audit?.panel ?? 3)));
    const seconds = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f.video], {encoding: 'utf8'}).stdout) || 0;
    if (!seconds) die(`could not read the length of ${f.video}`);
    const every = sampleEvery(seconds);
    // Keep the video this round saw (a copy-on-write clone where the disk can), so the loops can be watched side by side.
    mkdirSync(dirname(f.auditVideo(round)), {recursive: true});
    copyFileSync(f.video, f.auditVideo(round), fsConstants.COPYFILE_FICLONE);
    mkdirSync(frames, {recursive: true});
    for (const x of readdirSync(frames)) if (x.endsWith('.png')) rmSync(join(frames, x));
    const ff = (a: string[]) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...a], {stdio: 'inherit'}); if (r.status !== 0) die('ffmpeg failed'); };
    ff(['-i', f.video, '-vf', `fps=1/${every},scale=1280:720`, join(frames, 't%03d.png')]);
    const count = readdirSync(frames).filter((x) => x.endsWith('.png')).length;
    const sheets: string[] = [];
    for (let i = 0; i * 36 < count; i++) {
      const sh = join(dir, `sheet-${i + 1}.png`);
      ff(['-start_number', String(i * 36 + 1), '-i', join(frames, 't%03d.png'), '-frames:v', '1', '-vf', 'scale=320:180,tile=6x6', sh]);
      sheets.push(sh);
    }
    console.log(`${count} frames (one every ${every} s), ${sheets.length} sheets -> ${dir}`);
    const narration = s.shots.map((x) => x.line.trim()).join(' ');
    // The auditors run on Settings' critic agent. On Claude: the model Settings names, with ffmpeg for extra frames.
    const critic = (ch as {explainer?: {critic?: string}}).explainer?.critic, {agent: on, model: criticModel} = parseModelRef(critic);
    const bin = agentBin('claude', resolve('..'));
    const targets = loadFormats(platformRoot()).find((x) => x.id === idOf(f.format))?.spec.audit ?? {};
    const t0 = Date.now();
    const runs = await Promise.all(Array.from({length: panel}, (_, i) => {
      const id = String.fromCharCode(97 + i), scratch = join(dir, `extra-${id}`);
      const brief = auditorBrief({seconds, every, frames, count, sheets, video: on === 'claude' ? f.video : resolve(f.auditVideo(round)), scratch, narration, round, noShell: on !== 'claude', also: Object.keys(targets), earlier: round > 1 ? 'yes' : undefined});
      writeFileSync(join(dir, `brief-${id}.md`), brief);
      console.log(`  auditor ${id}: looking…`);
      if (on !== 'claude') return agentOnce({bin, model: critic, binFor: (x: AgentId) => agentBin(x, resolve('..')), step: `auditor ${id}`, slug, root: process.cwd()}, brief, dir, [dir, resolve(dirname(f.auditVideo(round)))], 20 * 60_000)
        .then((text) => ({id, ok: true, text}), (e: Error) => ({id, ok: false, text: e.message}));
      return new Promise<{id: string; ok: boolean; text: string}>((ok) => {
        const p = spawn(bin, ['-p', brief, '--output-format', 'text', '--allowedTools', 'Read,Glob,Bash(ffmpeg:*),Bash(ffprobe:*)', '--add-dir', dir, ...(criticModel ? ['--model', criticModel] : [])], {cwd: dir, env: claudeEnv(process.env)});
        let out = '', err = '';
        const kill = setTimeout(() => p.kill('SIGTERM'), 20 * 60_000);
        p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
        p.on('close', (code) => { clearTimeout(kill); ok({id, ok: code === 0 && !!out.trim(), text: code === 0 ? out.trim() : `${out}\n${err}`.trim()}); });
        p.on('error', (e) => { clearTimeout(kill); ok({id, ok: false, text: e.message}); });
      });
    }));
    const good = runs.filter((r) => r.ok);
    for (const r of runs) {
      if (r.ok) writeFileSync(join(dir, `report-${r.id}.md`), r.text + '\n');
      console.log(`  auditor ${r.id}: ${r.ok ? 'report written' : `failed: ${r.text.slice(0, 200)}`}`);
    }
    if (good.length < Math.min(2, panel)) die(`only ${good.length} of ${panel} auditors answered: nothing to go on`);
    const scores = panelScores(good.map((r) => r.text));
    const summary = {round, overall: Number.isFinite(scores.overall) ? scores.overall : undefined, scores, reports: good.map((r) => `audit/round-${round}/report-${r.id}.md`), at: new Date().toISOString()};
    writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 1) + '\n');
    // The loop's record (the studio keeps loops and phase; a CLI run without a loop just adds the round).
    const loopF = f.auditLoop;
    const loop: AuditLoop = existsSync(loopF) ? readJson(loopF) : {loops: 0, round, phase: 'done', rounds: [], at: new Date().toISOString()};
    loop.rounds = [...loop.rounds.filter((r) => r.round !== round), summary].sort((a, b) => a.round - b.round);
    writeFileSync(loopF, JSON.stringify(loop, null, 1) + '\n');
    appendCostEntry(ledger, {at: new Date().toISOString(), provider: `${on}-plan`, kind: 'audit', slug, lang, scene: `audit round ${round}`, seconds: Math.round((Date.now() - t0) / 1000), usd: 0});
    console.log(`ok round ${round}: ${good.length} reports, overall ${summary.overall ?? '?'} (median)${Object.entries(scores).filter(([k]) => k !== 'overall').map(([k, v]) => `, ${k} ${v}`).join('')}`);
    if (belowTarget(scores, targets).length) console.log(`below the format's target: ${belowTarget(scores, targets).join(', ')}`);
  },
};
