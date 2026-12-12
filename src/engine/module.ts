/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'engine',
  title: 'Engine',
  where: '`src/engine/`, `cli/`',
  core: true,
  order: 1,
  summary: 'storyboard validation, markers (`{#m}`, `"@m"`), quantities (`$q.*`), plan, credit gates + ledger, voice library',
  commands: [
    {name: 'validate', file: 'validate', usage: ['vp validate <video>            schema, components, markers, quantities, languages']},
    {name: 'voice', file: 'voice', usage: ['vp voice <video> [--final [--confirm]] [--lang en,te] [--provider p] [--force]']},
    {name: 'stills', file: 'stills', usage: ['vp stills <video> [--lang ..]  review frames + contact sheet']},
    {name: 'render', file: 'render', usage: ['vp render <video> [--lang ..]  MP4 + SRT per language']},
    {name: 'make', file: 'make', usage: ['vp make <video> [--approve]    validate -> voice -> stills (-> render)', 'vp make --all [--approve]      every video through the queue']},
    {name: 'bench', file: 'bench', usage: ['vp bench <props.json>          render-speed benchmark (GL backend, workers, draft)']},
    {name: 'approve', file: 'approve', usage: ['vp approve <video> script|draft|status']},
    {name: 'audition', file: 'audition', usage: ['vp audition --lang te --text "..."   compare library voices (paid, capped)']},
    {name: 'panel', file: 'panel', usage: ['vp panel                       local web panel (keys, voices, jobs)']},
    {name: 'schema', file: 'export-schema', usage: ["vp schema                      JSON Schemas for this channel's storyboards"]},
    {name: 'channel', file: 'channel-check', usage: ['vp channel                     check channel.yaml']},
    {name: 'sfx', file: 'sfx', usage: ['vp sfx <video> [--write]       sound tied to the picture: propose (or add) a cue per transition and entry', 'vp sfx --roles                 sound roles and what each is for']},
    {name: 'master', file: 'master', usage: ['vp master <out.mp4> [--check]  loudness master: -14 LUFS, -1 dBTP']},
  ],
});
