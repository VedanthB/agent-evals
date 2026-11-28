# Known limits

What this version does not do, or does only partly, and why. DESIGN.md §19 has the summary.

## What the results can tell you

- **Statistical power is set by the number of tasks.** At the planning spread, 10 tasks detect
  a pass-rate difference of about 35 points 80% of the time, 20 tasks about 23 points. More
  trials per task help much less than more tasks. The report always states the detectable
  difference, so "no detectable difference" is never read as "no difference".
- **Results hold for the suite, not beyond it.** "Better" means a higher pass rate on these
  tasks. The sample suites are synthetic work for a marketing agency's CRM; they show how the
  platform measures, not how an agent will do on your real traffic. A team would add suites
  drawn from its own work.
- **One verdict per experiment.** An experiment compares two configs on one metric. Running
  many experiments and reporting the best one would need a multiple-comparison correction,
  which the platform does not apply.
- **Checks are only as good as their authors.** Each task's self-test proves the reference
  solution passes and the untouched files fail, but a check can still miss a wrong answer it
  wasn't written for. Check scripts are code and are reviewed like code.

## Running agents safely

- **The agent's shell can reach the internet,** because the runner calls OpenRouter from the
  same container. The sample tasks need no network, and trajectory checks can flag network
  commands. A stricter setup would route model traffic through a proxy and block the rest.
- **Runs share one container.** Each run executes as its own sandbox user that cannot read the
  platform code, the checks or other runs' files. Root inside the container, or a container
  escape, is outside this model. Hermes's own Docker backend was rejected because it needs the
  Docker socket, which is root on the host.
- **Hermes internals.** The runner depends on a few: callback signatures, session usage counters
  and the cached system prompt. The image digest pins Hermes, and a contract test runs the real
  runner against the mock model, so an upgrade that breaks the bridge fails before any spend.

## Cost and budget

- **Per-run cost is Hermes's estimate** from token counts and OpenRouter's price list. The
  actual charge comes from the key's usage, and [COSTS.md](COSTS.md) reports both.
- **The budget stops new runs, not runs in progress.** The worker starts no run once the next
  one would pass the budget, but a run already going finishes. If runs cost more than
  estimated, spending can end slightly above the budget.
- **Model routing.** OpenRouter can serve one model from different upstream providers, which
  can differ in speed and behaviour. Configs can pin the provider order.

## Scale and operation

- **One host, one worker pool, no accounts.** It is built for one trusted operator on their own
  machine. Workers are safe to run in parallel (claims and writes are fenced), but there is no
  authentication or multi-tenancy.
- **Live updates are polling,** every 2 seconds while something runs. That is plenty for one
  user and needs no extra infrastructure; many viewers would want server-sent events.
- **A dead worker is noticed only when there is work.** The sidebar reports "Not taking runs"
  when runs have been ready for 30 seconds and none is running. With an empty queue, a stopped
  worker and an idle one look the same.

## Not built yet

- `pnpm rescore`, to re-grade stored runs after a check changes (DESIGN.md §6.5).
- OpenAPI docs at `/api/docs`.
- A per-model rate limiter for providers with tight limits.
- Links from a check's evidence to the trace step that produced it.

## Known gaps in the code

Found in the independent review ([reviews](reviews/)) and not fixed yet:

- Most API read models are typed with the shared contracts (catalog, tasks, trace pages), but
  the report and run detail endpoints still return inferred types, so a renamed field there
  would not fail the build.
- Trace event payloads reach the web app as `unknown` and are narrowed by hand, although the
  runner's events have a schema.
- The web forms repeat some of the zod validation rules instead of using the shared schemas.
- Two views are larger than the rest: the new-experiment form (about 520 lines) and the run
  inspector (about 420 lines).
