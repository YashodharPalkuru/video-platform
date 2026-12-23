# Costs: the ledger and the caps

What everything cost, in ₹ and USD, and the limits that stop paid work.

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

Credit caps limit one provider's plan; money caps limit all paid work together. Both are checked by `vp audition` and by the explainer's voice, samples and music (`src/ledger/paid.ts`). Music counts as about 1,875 credits a minute, an estimate from its API price. Change the caps in the studio: channel settings, Spending limits.

## Library API (for the studio and other tools)

```ts
import {readCostLedger, resolvePricing, summarize, spendCheck, appendCostEntry, fmtMoney} from '@studio/video-platform/ledger';
```

The studio panel is `src/ledger/panel.ts`.
