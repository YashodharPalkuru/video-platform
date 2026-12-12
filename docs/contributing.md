# Contributing: add a tool to the platform

The platform is a small core (engine, schema, voice, render) plus **modules**: QA, Shorts, assets, the batch queue,
the cost ledger, YouTube, the studio. A module registers itself, so adding one never edits a shared list. Two
modules built at the same time do not conflict.

## Layout of a module

```
src/<id>/
  module.ts     manifest: commands, studio panel, README row             (required)
  config.ts     its channel.yaml section, key = <id>, zod only           (if it has settings)
  panel.ts      studio panel (data, not React)                           (if it shows in vp studio)
  *.ts          the logic: pure functions where possible, file I/O at the edges
cli/<command>.ts  the command: reads process.argv as if run directly, imports the logic from src/<id>
docs/<id>.md      what it does, for a user
test/<id>.test.ts
```

Then run `npm run modules`. It writes `src/modules.gen.ts`, `src/schema/config.gen.ts` and the README modules table.
Commit them. CI (`npm run modules -- --check`) and `test/modules.test.ts` fail if they are stale. On a merge
conflict in a generated file, run `npm run modules` again instead of editing it.

## module.ts

```ts
import {defineModule} from '../platform-module';
import {hello} from './panel';

export default defineModule({
  id: 'hello',                       // = folder name = channel.yaml key
  title: 'Hello',                    // README row
  where: '`src/hello`, `vp hello`',
  summary: 'what it does, one paragraph',
  docs: 'docs/hello.md',
  order: 80,                         // position in help and tables
  commands: [{name: 'hello', file: 'hello', usage: ['vp hello <video> [--draft]   one line']}],
  studio: hello,                     // optional panel
});
```

- `commands[].file` is `cli/<file>.ts`. `vp` routes to it and prints `usage` for `vp help` and `vp hello --help`.
  Set `ownHelp: true` when the command prints its own usage.
- Command names are unique across modules (a test checks).

## config.ts

```ts
import {z} from 'zod';
export const Hello = z.object({level: z.number().default(3)});
export const channelConfig = Hello.prefault({});   // every key needs a default: old channel.yaml files stay valid
```

Zod only, with no Node imports, because the channel schema also loads in Remotion's bundle. Read it as
`channel.<id>` (the `Channel` type picks it up from the generated list).

## Studio panel

A panel returns sections (stats, table, files, markdown, alert, actions). An action is a list of `vp` arguments,
and it runs through the job queue. See [studio.md](studio.md#extensions) and `src/studio/extension.ts`. Give a
disabled action a `disabled` reason (shown as text), and an action that costs money or uploads a `confirm` text.

## Running work

Long or heavy work runs as queue jobs (`src/queue`), never in its own scheduler. The studio and `vp queue` share
one queue, and slot limits (render 1, stills 1, claude 1, paid 1, light 4) hold across both. `slotFor(args)` in
`src/queue/plan.ts` puts a vp command in its slot. Add your command there if it is Chrome-heavy or paid.

## Conventions

| Topic | Rule |
|---|---|
| Errors | Throw `Error` with a message that says what to do. `vp` prints it on one line (the stack only with `VP_DEBUG=1`). Exit 1 on failure, 2 on bad usage. |
| Money | Anything paid goes through the voice gates or `spendCheck`, writes a ledger line (`appendCostEntry`), and needs an explicit `--confirm`. |
| Outputs | Write under the channel's `paths.out` (git-ignored). Write JSON atomically (temp file + rename). |
| Channel-agnostic | No channel names, topics or owner names in `src`, `cli`, `skills`, `docs` (`test/skills.test.ts`). |
| Tests | Pure logic gets unit tests; I/O gets one end-to-end test on `examples/minimal`. |
| Before a PR | `npm run typecheck && npm test && npm run modules -- --check` |
