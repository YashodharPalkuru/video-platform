/**
 * vp: the video platform CLI. Run from a channel repo (it reads ./channel.yaml), or pass --channel <dir>.
 *   vp validate <video>            schema, components, markers, quantities, languages
 *   vp voice <video> [--final [--confirm]] [--lang en,te] [--provider p] [--force]
 *   vp stills <video> [--lang ..]  review frames + contact sheet
 *   vp render <video> [--lang ..]  MP4 + SRT per language
 *   vp make <video> [--approve]    validate -> voice -> stills (-> render)
 *   vp bench <props.json>          render-speed benchmark (GL backend, workers, draft)
 *   vp approve <video> script|draft|status
 *   vp audition --lang te --text "..."   compare library voices (paid, capped)
 *   vp panel                       local web panel (keys, voices, jobs)
 *   vp studio [--workspace dir]    studio app: walk a video topic -> publish, review steps and scenes, comment
 *   vp workspace init|status [dir] platform + design + channel repos side by side (workspace.yaml)
 *   vp schema                      JSON Schemas for this channel's storyboards
 *   vp channel                     check channel.yaml
 *   vp check <video> [--stage voice]  numbers need sourced claims; pacing; translations
 *   vp master <out.mp4> [--check]  loudness master: -14 LUFS, -1 dBTP
 *   vp qa <video> [--draft] [--short]  automatic QA of a render: spec, blank/frozen frames, sound, captions, text
 *   vp facts init|sources|description|script|schema <video>
 *   vp queue add|run|status|list|stop|rm   batch: many videos x languages, resumable (cli/queue.ts)
 *   vp make --all [--approve]      every video through the queue
 *   vp ledger [--by slug,provider] [--month 2026-12] | add | prices   costs in ₹ and USD, caps used
 *   vp publish <slug> [--upload]   YouTube upload pack: dry run by default; uploads private (docs/youtube.md)
 *   vp analytics <slug>|--all      YouTube numbers -> videos/<slug>/performance/, performance/history.csv
 *   vp youtube login|status|logout sign in with your own Google OAuth client
 *   vp create-channel [folder]     new channel repo from the template (questions or flags)
 *   vp asset brief|new|check|save|list|missing|sheet   line-art icons and diagrams in the channel style
 *   vp shorts <video> [--dry] [--stills] [--render]  vertical Shorts cut from a long video (docs/shorts.md)
 * <video> = a slug under the channel's videos folder, or a path to a storyboard .json.
 */
import {extname} from 'node:path';
import {fileURLToPath} from 'node:url';

const COMMANDS: Record<string, string> = {studio: 'studio', workspace: 'workspace', validate: 'validate', voice: 'voice', stills: 'stills', render: 'render', make: 'make', approve: 'approve', audition: 'audition', panel: 'panel', schema: 'export-schema', channel: 'channel-check', check: 'facts', facts: 'facts', master: 'master', bench: 'bench', queue: 'queue', ledger: 'costs', publish: 'publish', analytics: 'analytics', youtube: 'youtube', 'create-channel': 'create-channel', asset: 'asset', shorts: 'shorts', qa: 'qa'};
const argv = process.argv.slice(2);
const ci = argv.indexOf('--channel');
if (ci >= 0) { process.chdir(argv[ci + 1]); argv.splice(ci, 2); }
const [cmd, ...rest] = argv;
if (!cmd || !COMMANDS[cmd]) {
  console.log(`usage: vp <${Object.keys(COMMANDS).join('|')}> [args]   (see cli/vp.ts)`);
  process.exit(cmd ? 2 : 0);
}
const ext = extname(fileURLToPath(import.meta.url)); // .ts from source, .js from the published dist/
const mod = fileURLToPath(new URL(`./${COMMANDS[cmd]}${ext}`, import.meta.url));
process.argv = [process.argv[0], mod, ...(cmd === 'check' ? ['check', ...rest] : rest)]; // each command reads its args as if run directly
await import(mod);
