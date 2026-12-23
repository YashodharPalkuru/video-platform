# Batch queue and cost ledger

Two tools for running a channel at volume: a **queue** that runs many videos × languages × steps unattended and picks up where it stopped, and a **ledger** that records what everything cost, shows it in ₹ and USD, and stops paid work at the channel's caps.

## Queue

```sh
vp queue add --all --steps validate,voice,stills --run       # draft every video (free voice) and make review stills
vp queue add tides tides --lang en,te --steps render --draft --run
vp queue status                                               # newest queue: jobs, time left, spend
vp queue run                                                  # resume (after Ctrl-C, a crash, or a reboot)
vp queue run --retry-failed                                   # put failed and blocked jobs back in line
vp queue stop                                                 # from another terminal: pause; running jobs go back to pending
vp queue list
vp make --all [--approve]                                     # = queue add --all --steps validate,voice,stills[,render] --run
```

| Option | Meaning |
|---|---|
| `--steps` | any of `validate, voice, stills, render` (default `validate,voice,stills`) |
| `--lang en,te` | only these languages (each video keeps only the ones in its `meta.langs`) |
| `--draft` | render at 720p (review); default is the final 1080p render |
| `--provider espeak` | voice provider for every voice job (e.g. on Linux, where the free draft voice needs macOS `say`) |
| `--final-voice` | paid narrator voice (see Paid work below) |
| `--allow-below-standard` | final renders that miss the visual standard still pass |
| `-j 2` | most jobs at once (run) |
| `--retries 1` | automatic extra attempts per failed job (default 0: failures are usually real) |

**How it runs.** Each job is one `vp` command, run as its own process in the channel folder, so a crash in one job cannot take the queue down. Per video: `validate` once, then per language `voice`, then `stills` and `render` (both wait for that language's voice; render does not wait for stills). A failed job blocks only the jobs that need it; everything else carries on.

**Limits.** At most `-j` jobs at once (default 2), and per kind of work (slot): `render` 1, `stills` 1 (Chrome-heavy; Remotion already uses several workers inside one job), `paid` 1, `claude` 1, `light` (validate, draft voice) 4. Slot limits hold channel-wide, across every runner: before a job starts, its runner leases a place in `<out>/queue/.slots/` (released when the job ends, freed if the process died). So two `vp queue run`s, or a batch queue and the studio, never render at the same time.

**The studio uses this queue.** Every studio run (a vp step, a panel action, a Claude step) is a one-job queue with `origin.by: studio`; `vp queue list` shows it, the studio's runs bar reads it back. Claude jobs are `kind: claude` (Claude Code arguments instead of vp arguments); the shared executor is `cli/queue-exec.ts`.

**Files.** `<out>/queue/<id>/`: `queue.json` (the plan), `jobs/<job>.json` (one status file per job, rewritten atomically on every change), `logs/<job>.log` (the command's output), `run.lock` (the runner's pid while it runs). Readers (CLI, studio) never need the runner. A lock left by a dead runner is taken over on the next `run`; jobs it left `running` start again.

**Estimates.** `add` prints an estimate per job. Render time is learned from finished queue renders (seconds per second of video, draft and final apart), else from the ledger's render lines, else from the 11 Dec 2026 benchmark. Voice and stills are learned per scene from earlier queues. `status` shows time left as "at least the busiest slot's work": rough, and labelled as such.

## Paid work

`--final-voice` (or a paid `--provider`) makes voice jobs paid. Before queueing, `add` runs the same checks as `vp voice --final` for every video: script and draft approved, no `[VERIFY]`, keys present. It prints the exact credit and money estimate (cache-aware), and checks the whole queue against the monthly credit cap and the money caps. Any problem stops the queue from being created (`STOP` lines).

At run time paid jobs are **held** unless you run with `--confirm`, run **one at a time** (each job's cap check sees the previous job's spend), and each job still passes the voice gates itself. Nothing in the queue can spend more than `vp voice --final --confirm` run by hand.

## Ledger

`channel.yaml paths.ledger` (default `ledger/voice-credits.jsonl`; the name is kept so existing ledgers keep counting toward the caps). One JSON line per paid call (voice, audition, panel sample) and per render; any module can add lines (`appendCostEntry` from `@studio/video-platform/ledger`).

```sh
vp ledger                                   # this month, by video and provider, in ₹ and USD; caps used
vp ledger --by month --all                  # history
vp ledger --by provider,kind --video tides
vp ledger add --provider openai --usd 0.12 --video tides --note "thumbnail ideas"   # any other paid API
vp ledger prices                            # prices, rate, and their dates
```

Lines record usage (credits, characters, seconds), not money. Money is worked out when a report is made, from a price table, so history is re-priced if prices change. A line can carry an exact `usd` when the provider billed one; that wins.

| Default | Value | Source |
|---|---|---|
| ElevenLabs | $0.00008 per credit (Multilingual v2 $0.08 / 1K chars at 1 credit/char; Flash $0.04 / 1K at 0.5) | elevenlabs.io/pricing/api, 11 Dec 2026 |
| Local render | $0 per minute (machine time is still shown) | |
| USD → INR | 92.24 | Wise mid-market, 11 Dec 2026 |
| Google, Azure, Sarvam | not priced: their lines show as "unpriced" until you add a price | |

Subscription credits are prepaid: the ₹ figure is what the usage is worth at API rates, not an extra bill.

### Claude tokens (API-equivalent)

Every Claude run (studio steps, reviews, the video lead, the studio chats when they run through the queue) adds a
`kind: claude` line: the run's tokens (`input`, `output`, `cacheRead`, `cacheWrite`) and `apiEquivalentUsd`, Claude
Code's own estimate at API prices (`total_cost_usd` and `modelUsage` from the stream-json result message;
[docs](https://code.claude.com/docs/en/agent-sdk/cost-tracking), checked 12 Dec 2026). Both are client-side estimates.

- On a Pro/Max plan this is **not money**: it is what the same work would cost on the API. Reports show it apart
  ("Claude tokens", "Claude by step/video", the `vp ledger` Claude line) and it never counts against `budget.spend`.
- A resumed Claude session (the video lead) reports the session's whole total; the line keeps only the run's own
  share (this total minus the last one logged for the session).
- The studio's run list shows each Claude run's tokens and API-equivalent cost.

## channel.yaml

```yaml
budget:
  perRun: 8000          # credits per paid voice run (existing)
  perMonth: 25000       # credits per month, per provider (existing)
  spend:                # NEW, optional: money caps over all paid work
    currency: INR       # or USD
    perMonth: 2000
    perVideo: 500
costs:                  # NEW, optional
  usdInr: 92.24         # env VP_USD_INR wins
  usdInrAsOf: 2026-12-11
  prices:
    google: {char: 0.000016}
    render: {minute: 0}
```

Credit caps limit one provider's plan; money caps limit all paid work together. Both are checked by `vp voice --final`, `vp audition`, the voice panel and the queue, and by the explainer's voice, samples and music (`src/ledger/paid.ts`). Music counts as about 1,875 credits a minute, an estimate from its API price. Change the caps in the studio: channel settings, Spending limits.

## Library API (for the studio and other tools)

```ts
import {QueueStore, summarizeQueue, planJobs, runQueue} from '@studio/video-platform/queue';
import {readCostLedger, resolvePricing, summarize, spendCheck, appendCostEntry, fmtMoney} from '@studio/video-platform/ledger';

const store = new QueueStore(join(root, channel.paths.out, 'queue'));
const view = store.read(store.latest()!);                       // plan + status of every job + runner
const ledger = readCostLedger(join(root, channel.paths.ledger));
const s = summarizeQueue(view, ledger, resolvePricing(channel.costs));   // counts, time left, spend per job
```

`runQueue(store, id, {exec})` takes the way a job runs as a function, so other runners (a cloud renderer, a test fake) plug in without changes. The studio panels are `src/queue/panel.ts` and `src/ledger/panel.ts`.
