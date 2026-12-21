# Coding agents: Claude, OpenAI Codex, Gemini

Every studio job can run on any of four coding-agent CLIs, **the lead (the studio chat) included**: Setup › Models picks
one per job (lead, research, story, critic, quick asks, images), or one model for everything. A video keeps the lead it
started with (one agent, one session, resumed with that agent's own flag); new videos take the channel's lead, or one
picked on the New video form. Differences the studio absorbs:

| | Claude | Codex / Antigravity / Gemini CLI |
|---|---|---|
| A message while the lead works | joins its answer (stdin) | waits in the chat and goes when it finishes |
| Helpers (research, story, critic) | `vp helper <job>` on Setup's model for that job | same |
| Paid or outward steps | refused by vp in any agent run (`VP_AGENT_RUN`), plus Claude's deny list | refused by vp in any agent run |
| A run that prints nothing for 20 min | (exempt: a long vp command is quiet) | stopped, with the reason in the chat |
| An empty answer | shown as failed, with the reason | same (e.g. Antigravity blocked a command) |

| Agent | CLI | Sign-in | Skills reach it by | Cost in the ledger |
|---|---|---|---|---|
| `claude` | Claude Code `claude -p` | Pro/Max login (`claude auth login`) | platform plugin (`--plugin-dir`) | Claude Code's own estimate |
| `codex` | OpenAI Codex `codex exec --json` | ChatGPT plan (`codex login`) or `CODEX_API_KEY` | prompt names `skills/<skill>/SKILL.md` | tokens × src/agents/prices.ts |
| `agy` | Antigravity CLI `agy -p` | Google account (AI Pro/Ultra) | prompt names the SKILL.md | tokens × price list |
| `gemini` | Gemini CLI `gemini -p` | **paid** Gemini API key only (since 18 Jun 2026) | prompt names the SKILL.md | tokens × price list |

All of it is **API-equivalent** (what the run would cost on the API). On a plan it is not money, so it never counts
against `budget.spend` caps.

## Choose per step

`channel.yaml` `models:` takes `agent:model`; a plain value is Claude.

```yaml
models:
  steps:
    research: codex:gpt-6.2-sol       # OpenAI through Codex
    localize: agy:default             # Gemini, your Google AI plan's default model
  review: gemini:gemini-3.8-flash     # Autopilot checks (lead off) on Gemini CLI with an API key
agents:
  isolate: true                       # runs load only the platform (see below)
  prices:                             # optional: add or correct a model's API price, USD per 1M tokens
    gpt-6.4-sol: {input: 2, cachedInput: 0.1, output: 10}
```

The studio's Profile page (Models and agents) writes the same values. `vp agents` shows what is installed and signed in.

## Setup on the Mac

| Agent | Install | Then |
|---|---|---|
| Codex | `npm i -g @openai/codex` | `codex login` (ChatGPT) |
| Antigravity | antigravity.google/docs/cli | run `agy` once to sign in. The studio passes its allow rules to each run (`--settings`); `vp agents` prints them |
| Gemini CLI | `npm i -g @google/gemini-cli` | `export GEMINI_API_KEY=...` (paid key) |

Binaries: `STUDIO_CODEX_BIN`, `STUDIO_AGY_BIN`, `STUDIO_GEMINI_BIN`, or a link in `<workspace>/.bin/`.
API keys in the shell are removed from Codex and Antigravity runs (plan login wins) unless `STUDIO_CODEX_API_KEY=1` /
`STUDIO_AGY_API_KEY=1`. Gemini CLI keeps its key: it is the login.

## How each agent is held to the step

| | Claude | Codex | Antigravity | Gemini CLI |
|---|---|---|---|---|
| Writes | `acceptEdits` + tool allow/deny lists | sandbox `workspace-write` (channel + `--add-dir`) | `--mode accept-edits` | `--approval-mode auto_edit` |
| Read-only check | `default` + read tools only | sandbox `read-only` | `--mode plan` | `--approval-mode plan` |
| Commands (vp, node) | allow list | inside the sandbox, `approval_policy="never"` (the lead may use the network for installs) | only the per-run allow rules (others skipped: an empty answer, shown as failed) | need approval: skipped headless |
| No push/commit/paid voice | deny list + prompt + vp refuses (`VP_AGENT_RUN`) | prompt + vp refuses | prompt + vp refuses | prompt + vp refuses |
| Resume a step's session | `--resume` | `exec resume <thread>` | `--conversation <id>` | `--resume <id>` |
| `agents.isolate` | `--setting-sources project,local --strict-mcp-config` | `--ignore-user-config` | no flag | no flag |

Claude's tool lists are the tightest. Codex's OS sandbox is the strongest boundary. Antigravity and Gemini CLI rely
more on the prompt; prefer them for text steps (Research, Localize, Publish pack, checks) until a real run shows more.

## Prices used (USD per 1M tokens, 13 Dec 2026)

| Model | Input | Cached | Output | Source |
|---|---|---|---|---|
| gpt-6.3-astra | 8 | 0.40 | 40 | benchlm.ai (OpenAI page not updated when read) |
| gpt-6.2-astra | 8 | 0.40 | 40 | developers.openai.com/api/docs/pricing |
| gpt-6.x-sol | 2 | 0.10 | 10 | developers.openai.com/api/docs/pricing |
| gpt-6-luna | 0.10 | 0.01 | 0.50 | benchlm.ai |
| gemini-4-carbon | 4 | 0.20 | 20 | aistudio.google.com/docs/pricing |
| gemini-3.8-flash | 0.75 | 0.075 | 3.75 | same; doubles on 1 Jan 2027 |
| gemini-3.5-flash-lite | 0.30 | 0.03 | 2.50 | same |

For comparison, Claude: Opus 5.5 $4/$20, Sonnet 5.5 $2/$10, Fable 5.2 $8/$40.

## Known limits

- Tested with recorded and fake CLI output only (Gemini CLI 0.73 error stream recorded for real; Codex 0.177 flags
  parsed for real up to sign-in). No signed-in run of Codex, Antigravity or Gemini yet.
- Antigravity `-p` printed nothing with an open stdin pipe in 1.0.x (github.com/google-antigravity/antigravity-cli/issues/76);
  the executor closes stdin for every agent.
- Whether Antigravity's `input_tokens` includes cached tokens is not documented; the parser decides from `total_tokens`.
- Codex `input_tokens` is taken to include `cached_input_tokens` (OpenAI usage convention).
- Autopilot still needs Claude Code signed in (lead, chat).

## End-to-end test (no model, no sign-in)

`npm run e2e` (scripts/e2e/run.mjs) starts a real `vp studio` on a copy of examples/minimal, makes a new video and lets
Autopilot walk Topic → draft render. `scripts/e2e/fake-agent.mjs` stands in for the agent: it answers in Claude Code's
stream-json (or Codex's `exec --json`) and writes each step's files; every vp step (fact check, draft voice, stills,
render, check) runs for real. It also asks the studio chat one question and checks how runs were started (plugin,
sandbox, lead session id then resume). CI runs it three ways:

| Run | Expect |
|---|---|
| `node scripts/e2e/run.mjs` | Claude path, lead on: `done`, draft mp4 for en and es |
| `--strict` | platform visual standard as is: the fixes run, then Autopilot **blocks** on the standard |
| `--agent codex` | steps and checks on the Codex adapter, lead on Claude: `done` |

`--no-lead` runs plain reviews; `--keep` leaves `examples/_e2e-*/` (git-ignored). Needs espeak-ng and ffmpeg.
It proves the wiring, not the quality of a real model's work.

## Adding an agent

1. `src/agents/<name>.ts`: an `Adapter` (args from an `AgentRun`, env, a stream parser returning `StreamEvent`s,
   `skills: 'path'` unless it can load the platform plugin, login text).
2. Add the id to `AGENT_IDS` (src/agents/types.ts), `ADAPTERS` (src/agents/index.ts), the `Model` pattern in
   src/models/config.ts and `JobSpec.agent` (src/queue/types.ts). Add it to `SESSION_AGENTS` only if it can start a
   session under a chosen id (then it can run the video lead).
3. Prices in src/agents/prices.ts; a fixture of its real stream in test/fixtures/agents/; a mode in scripts/e2e/fake-agent.mjs.
