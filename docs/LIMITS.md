# Known limits

What this version does not do, or does only partly, and why. DESIGN.md §19 has the summary.

## What the results can tell you

- **Statistical power is set by the number of tasks.** At the planning spread, 10 tasks detect
  a pass-rate difference of about 35 points 80% of the time, 20 tasks about 23 points. More
  trials per task help much less than more tasks. The report always states the detectable
  difference, so "no detectable difference" is never read as "no difference".
- **Agency-core is within Haiku's reach.** In the real experiment Haiku 5.5 and Sonnet 5.5 both
  passed every core task, so this suite answers "is Sonnet worth it here?" (no) but cannot
  show where a stronger model helps. That needs harder tasks, written and hashed before a run.
- **Results hold for the suite, not beyond it.** "Better" means a higher pass rate on these
  tasks. The sample suites are synthetic work for a marketing agency's CRM; they show how the
  platform measures, not how an agent will do on your real traffic. A team would add suites
  drawn from its own work.
- **One verdict per experiment.** An experiment compares two configs on one metric. Running
  many experiments and reporting the best one would need a multiple-comparison correction,
  which the platform does not apply.
- **"Same" means within ±10 points.** That margin is a product judgment about which
  differences matter, fixed in `EQUIVALENCE_MARGIN`. A team with a stricter bar would lower it,
  and would then need more tasks to ever reach "same".
- **Planning assumes three trials.** The detectable difference shown before a run uses a spread
  that includes the noise of three trials per task; with fewer trials the real figure is worse.
  The report recomputes it from the spread the runs actually show.
- **Checks are only as good as their authors.** Each task's self-test proves the reference
  solution passes and the untouched files fail, but a check can still miss a wrong answer it
  wasn't written for. Check scripts are code and are reviewed like code.

## Running agents safely

- **The agent's shell can reach the internet,** because the runner calls the model provider
  from the same container. The sample tasks need no network, and trajectory checks can flag network
  commands. A stricter setup would route model traffic through a proxy and block the rest.
- **The worker container can reach the database.** Agents run inside the worker container,
  which needs Postgres. Slot users can't read the worker's environment or `/app`, but the
  default database password is public in this repo, so an agent that installs a Postgres
  client could connect. On a shared machine, set a random `POSTGRES_PASSWORD` in `.env` before
  the first start. The full fix, a least-privilege database role plus a firewall rule that
  blocks slot users from the database port, is not built.
- **The model key is in the runner's memory.** The worker hands it to the runner on stdin, and
  neither the runner's environment nor the agent's shell gets it. But the runner and the
  agent's shell run as the same slot user, so a hostile agent could in principle read the key
  from the runner process. The sample agents are trusted models; a hardened setup would keep
  the key in a proxy outside the sandbox, which the proxy above would also give.
- **Runs share one container.** Each run executes as its own sandbox user that cannot read the
  platform code, the checks or other runs' files. Root inside the container, or a container
  escape, is outside this model. Hermes's own Docker backend was rejected because it needs the
  Docker socket, which is root on the host.
- **Hermes internals.** The runner depends on a few: callback signatures, session usage counters
  and the cached system prompt. The image digest pins Hermes, and a contract test runs the real
  runner against the mock model, so an upgrade that breaks the bridge fails before any spend.

## Cost and budget

- **Per-run cost is an estimate:** each call's tokens at the list price in a bundled table
  (Anthropic) or Hermes's figure (OpenRouter). The actual charge is on the provider's bill, and
  [COSTS.md](COSTS.md) reports both. When Anthropic changes a price, the table needs updating
  by hand.
- **Calls are priced per step.** A step is usually one model call; when Hermes retries inside
  a step, its calls are judged by their average prompt length for Haiku 5.5's long-context
  rate, so a step mixing one long and one short call can be priced at the wrong card.
- **The budget stops new runs, not runs in progress.** The worker starts no run once the next
  one would pass the budget, but a run already going finishes. If runs cost more than
  estimated, spending can end slightly above the budget.
- **Models and sampling.** The paid configs call the Claude API directly, so every call is
  served by Anthropic. The 5.5 models reject temperature and the other sampling settings, so
  none is set; their sampling is whatever Anthropic serves. Comparing models from other
  vendors needs an OpenRouter key and configs with `provider: openrouter`.
- **"Reasoning off" differs by model.** Haiku 5.5 turns thinking off entirely; Sonnet 5.5's
  lowest setting (`between_tools`) still writes short notes between tool calls; Opus 5.5
  cannot turn thinking off at all, so an Opus config with reasoning off still thinks.

## Scale and operation

- **One host, one worker pool, no accounts.** It is built for one trusted operator on their own
  machine. Workers are safe to run in parallel (claims and writes are fenced), but there is no
  authentication or multi-tenancy.
- **Live updates are polling,** every 2 seconds while something runs. That is plenty for one
  user and needs no extra infrastructure; many viewers would want server-sent events.
- **Shutdowns count toward the retry limit.** A run released when its worker stops keeps its
  attempt count, so a run interrupted by two restarts gets fewer retries for real failures.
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
- The sandbox (per-slot users, `/app` unreadable, checks absent during the run) is built into
  the image. `scripts/compose-smoke.sh`, run in CI, proves runs work as slot users; it took a
  real smoke test to find that they didn't (the runs folder was root-only). Nothing yet tests
  that the isolation holds: that a slot user cannot read `/app`, the checks or another run.
- Report-only checks, such as whether the agent loaded the skill (weight 0.1), count toward the
  score, which slightly favours the arm that has the skill.
- Money is stored as double-precision floats; fine at these amounts, but a ledger would use
  `numeric`.
