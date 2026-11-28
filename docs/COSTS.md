# Costs

**Status: planning figures.** No paid run has happened yet. After the first real runs, the
measured numbers replace the estimates here, next to what OpenRouter actually charged.

## Where the numbers come from

- **Per run, from Hermes.** Hermes counts input, output and cache tokens for every model call
  and prices them. For OpenRouter models it marks the price as estimated from the models API.
  The worker stores each run's usage and cost, and the report sums them per config.
- **Per experiment, from OpenRouter.** The key's usage before and after each experiment is
  the actual charge. This file will report both figures, so any gap between Hermes's estimate
  and the bill is visible.
- **Before a run, from a token profile.** With nothing measured yet, the estimate assumes about
  120k input and 3k output tokens per run (six model calls carrying Hermes's system prompt),
  with no prompt-cache savings.

The formula for one experiment is `runs × (input tokens × input price + cache-read tokens ×
cache price + output tokens × output price)`, where runs = tasks × 2 configs × trials.

## Planning figures

OpenRouter prices on 2026-11-28:

| Model                         | Input, per million | Output, per million | Estimated run |
| ----------------------------- | ------------------ | ------------------- | ------------- |
| `anthropic/claude-haiku-5.5`  | $0.10              | $0.50               | $0.0135       |
| `anthropic/claude-sonnet-5.5` | $2.00              | $10.00              | $0.27         |
| Mock model (offline)          | free               | free                | $0.00         |

| Experiment                                                           | Runs      | Estimate |
| -------------------------------------------------------------------- | --------- | -------- |
| One Haiku experiment, 10 tasks × 3 trials × 2 configs                | 60        | $0.81    |
| Haiku against Sonnet, 10 tasks × 3 trials                            | 30 + 30   | $8.51    |
| Everything planned, pilots included ([EXPERIMENT.md](EXPERIMENT.md)) | about 295 | $12.97   |

The cap for all development, pilots and experiments is $20.

## How spending is controlled

- **No paid call without a key.** Without `OPENROUTER_API_KEY`, configs that use OpenRouter
  cannot start; the mock configs still run end to end.
- **Each experiment has a budget.** The worker reserves the estimated cost of every run in
  progress and starts no run once the next one would pass the budget. Runs already going
  finish, so spending can end slightly above the budget when runs cost more than estimated.
- **A model without a price cannot run.** The budget could not stop spending on it, so the
  estimate refuses it up front.
- **Abandoned attempts are charged.** A run interrupted by shutdown, a worker error or a lost
  lease still adds what it spent before being retried.

## Running costs beyond this take-home

- **A nightly regression check** of 30 tasks × 3 trials × 2 configs on Haiku would cost about
  $2.40 a night at these figures.
- **Hosting for a team** needs a small VM and a managed Postgres, roughly $30 to $60 a month.
  Model spend dominates.

## Measured

Not measured yet.
