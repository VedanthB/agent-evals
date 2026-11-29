# Costs

**Status: planning figures.** No paid run has happened yet. After the first real runs, the
measured numbers replace the estimates here, next to what the Claude Console reports for the
same period.

## Where the numbers come from

- **Per run, from the platform.** Hermes counts uncached input, output, cache-read and
  cache-write tokens for every model call; the runner reports the running totals after each
  call and at the end. The worker prices each call from Anthropic's list prices, bundled in
  `apps/api/src/models/anthropic-models.ts` (Hermes v0.23.4 has no prices for the 5.5 models),
  stores each run's usage and cost, and the report sums them per config. For OpenRouter models
  the worker uses Hermes's figure, from OpenRouter's own accounting, when there is one.
- **Per experiment, from Anthropic.** The Console's usage page for the experiment's time
  window is the actual charge. This file will report both figures, so any gap between the
  platform's estimate and the bill is visible.
- **Before a run, from a token profile.** With nothing measured yet, the estimate assumes six
  model calls, about 120k input and 3k output tokens per run (Hermes's system prompt is resent
  on every call), with no prompt-cache savings.

Per call, cost = `uncached input × input price + cache reads × cache-read price + cache writes
× cache-write price + output × output price`, at the call's rate card. An experiment is the
sum over its runs, where runs = tasks × 2 configs × trials.

## Planning figures

Anthropic list prices on 2026-11-28, per million tokens:

| Model                                 | Input | Output | Cache read | Cache write (5 min) | Estimated run |
| ------------------------------------- | ----- | ------ | ---------- | ------------------- | ------------- |
| `claude-haiku-5-5`, prompt ≤ 100K     | $0.10 | $0.50  | $0.01      | $0.125              | $0.0135       |
| `claude-haiku-5-5`, prompt above 100K | $0.50 | $2.50  | $0.05      | $0.625              |               |
| `claude-sonnet-5-5`                   | $2.00 | $10.00 | $0.10      | $2.50               | $0.27         |
| Mock model (offline)                  | free  | free   | free       | free                | $0.00         |

- **Haiku 5.5 has two rate cards.** A call whose prompt (uncached input plus cache reads and
  writes) is longer than 100K tokens costs five times as much, on every token type. The worker
  picks the card per call, so one long call late in a run doesn't reprice the earlier ones.
- **Caching makes real runs cheaper than the estimate.** Hermes marks its system prompt and
  the conversation for Anthropic's prompt cache. A write costs 1.25× input once; every later
  call reads it at a tenth of input on Haiku and a twentieth on Sonnet. Hermes is pinned to the
  five-minute cache, so the one-hour rate (2× input) never applies.
- **Thinking is off in every paid config,** so there are no thinking tokens to pay for. On
  Sonnet 5.5 "off" is its `between_tools` setting: the short notes it writes between tool calls
  are billed as output.

| Experiment                                                           | Runs      | Estimate |
| -------------------------------------------------------------------- | --------- | -------- |
| One Haiku experiment, 10 tasks × 3 trials × 2 configs                | 60        | $0.81    |
| Haiku against Sonnet, 10 tasks × 3 trials                            | 30 + 30   | $8.51    |
| Everything planned, pilots included ([EXPERIMENT.md](EXPERIMENT.md)) | about 295 | $12.97   |

The cap for all development, pilots and experiments is $20.

## How spending is controlled

- **No paid call without a key.** Without `ANTHROPIC_API_KEY`, configs that use Anthropic
  cannot start (likewise `OPENROUTER_API_KEY` for OpenRouter configs); the mock configs still
  run end to end.
- **Each experiment has a budget.** The worker reserves each running attempt's setup-specific
  estimate and claims a queued run only when that run's estimate fits the balance. Running
  attempts finish, so spending can land above the budget when their actual cost exceeds the
  estimates.
- **A model without a price cannot run.** The budget could not stop spending on it, so the
  estimate refuses it up front.
- **Abandoned attempts are charged.** A run interrupted by shutdown, a worker error or a lost
  lease still adds what it spent before being retried.
- **A spend limit on the key.** Set a monthly limit for the workspace in the Claude Console
  before the first paid run, as a backstop to the platform's own budget.

## Running costs beyond this take-home

- **A nightly regression check** of 30 tasks × 3 trials × 2 configs on Haiku would cost about
  $2.40 a night at these figures, less with caching.
- **Hosting for a team** needs a small VM and a managed Postgres, roughly $30 to $60 a month.
  Model spend dominates.

## Measured

**Smoke test, 2026-11-28:** one run of each model on `agency-core/lead-source-conversion`, an
easy task. Both passed. Token counts are Hermes's; costs are the platform's per-call pricing.

| Model               | Calls | Uncached input | Cache reads | Cache writes | Output | Cost    | Planning figure |
| ------------------- | ----- | -------------- | ----------- | ------------ | ------ | ------- | --------------- |
| `claude-haiku-5-5`  | 4     | 10             | 24,089      | 9,980        | 1,761  | $0.0024 | $0.0135         |
| `claude-sonnet-5-5` | 5     | 12             | 32,423      | 10,178       | 1,805  | $0.0468 | $0.27           |
|                     |       |                |             |              |        | $0.0491 | $0.2835         |

- **Caching carries almost all the input.** The first call writes Hermes's system prompt and
  tool definitions (about 10K tokens) to the cache; every later call reads them back. Only a
  dozen input tokens per run were billed at the full rate.
- **Each run cost about 18% of its planning figure,** because the profile assumes no caching
  and six calls. Harder tasks take more calls, so the pilot will give the typical figure.
- **Cache writes were the largest item here,** 54% of the Sonnet run's cost, because the cache
  was cold. Across E3's 60 runs (below), runs shared the cached tool definitions and most of
  the system prompt.
- **Hermes reported both costs as unknown,** as expected: v0.23.4 has no prices for the 5.5
  models, which is why the platform prices Anthropic runs itself.
- **Earlier attempts of these two runs cost nothing.** They stopped before the first model
  call, on a sandbox permission bug in the Docker setup (fixed, and now covered in CI).

**Pilot, 2026-11-28:** 60 Haiku runs, one trial per task across the three suites.

| Experiment                         | Runs | Spent   | Per run |
| ---------------------------------- | ---- | ------- | ------- |
| agency-core, Haiku A/A             | 20   | $0.0370 | $0.0019 |
| agency-skills, without/with skill  | 20   | $0.0468 | $0.0023 |
| agency-memory, without/with memory | 20   | $0.0481 | $0.0024 |
| **Pilot**                          | 60   | $0.1318 | $0.0022 |

- **A typical Haiku run costs about $0.002,** a sixth of the $0.0135 planning figure; the
  median is $0.0019 and the dearest run $0.0101 (ten model calls searching for a playbook it
  didn't have).
- **At these rates the rest of the plan costs about $2 rather than $12:** about $0.40 for
  E0–E2's 180 Haiku runs, and about $1.50 for E3, almost all of it the 30 Sonnet runs.

**E0–E3, 2026-11-28:** 240 runs, $1.35.

| Experiment                 | Runs | Spent   | Haiku per run | Sonnet per run |
| -------------------------- | ---- | ------- | ------------- | -------------- |
| E0: Haiku A/A              | 60   | $0.1207 | $0.0020       |                |
| E1: the playbook skill     | 60   | $0.1381 | $0.0018–28    |                |
| E2: memory                 | 60   | $0.1372 | $0.0017–29    |                |
| E3: Haiku against Sonnet   | 60   | $0.9579 | $0.0018       | $0.0301        |
| **Every paid run to date** | 302  | $1.535  |               |                |

- **A Sonnet run costs about 16.3 times a Haiku run** on the same tasks ($0.030084 against
  $0.001847), close to the ratio of their list prices; the two used about the same number of
  calls (4.4 and 4.2).
- **Cheaper with the skill or memory:** configs that had what they needed finished in fewer
  calls (3.7–3.8 against 6.5) and cost about a third less per run than the baseline, which
  spent its calls searching for rules it didn't have.
- **Where the money goes, across E3's 60 runs:** 88% of all input tokens were read from the
  prompt cache, and fewer than 1% were billed at the full input rate. Each run wrote about
  4.7K tokens to the cache: its own part of the system prompt (which names the run's working
  directory) and each new turn of the conversation. Output is now the largest share of the
  cost (49% for both models), then cache writes (32% Haiku, 39% Sonnet) and cache reads (18%,
  12%).
- **The whole plan used about $1.535 in model tokens against $12.03 planned,** inside the $20 cap with room for an
  exploratory follow-up.

The Console's figure for the same window is still to be compared with these, once its usage
page has caught up.
