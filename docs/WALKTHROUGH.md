# Walkthrough

A guided tour for someone new to the project: what was asked, what was built, how a run moves through the system, how it was reviewed, and how the demo goes. Links open the files they name. For the full design and the reasons behind each decision, read [DESIGN.md](DESIGN.md).

## 1. What was asked

HighLevel's take-home for a "Full Stack Builder" asks for an **agent evals platform on Hermes Agent**. In their words, it must let a user:

1. define a set of tasks, and how each task is scored;
2. define agent configurations (model, skills, memory, tools);
3. run the tasks under each configuration;
4. see whether one configuration is better, and how confident we can be;
5. inspect an individual run to understand why it passed or failed.

**Constraints:**

- NestJS backend, Vue 3 frontend, TypeScript throughout.
- Runs locally with a single command.
- Includes a sample task set.
- Documents its assumptions.

**Deliverables:**

- Production-grade source in Git with a README.
- A design document.
- Known limits and approximate costs.
- The results of one real experiment comparing two configurations.
- A video.

**Decisions I made early:**

- OpenRouter as the model provider. Later, with an Anthropic key in hand, I moved the sample configs to the Claude API directly (DESIGN.md §20) and kept OpenRouter for other vendors.
- Docker Compose for the single command.
- Four sample experiments.
- A $10–20 cap on model spend.
- A lean UI plus a config form.
- No paid model call until the platform is built, reviewed and walked through (the spend gate).

## 2. What was built

An experiment runs one **suite** of tasks under two **configs** (baseline and candidate), several **trials** per task. Every run is scored by the task's **checks** and fully traced. The report pairs results task by task and gives a verdict with a 95% confidence interval.

```
 Browser                      apps/web (Vue 3 SPA, served by the API in Docker)
    │  REST /api, polled every 2 s while something is running
    ▼
 NestJS API                   apps/api/src/main.ts
    │  catalog · configs · experiments · runs · reports · health
    │  SQL (Drizzle)
    ▼
 PostgreSQL                   definitions, experiments, runs (the work queue),
    ▲                         trace events, check results, artifacts
    │  claim runs with leases, write results
 Worker                       apps/api/src/worker.ts (same codebase, second entry point)
    │  scheduler → RunExecutor ×3 slots (default) → scoring
    │  spec on stdin, events back on file descriptor 3 (JSON lines)
    ▼
 runner/hermes_runner.py      one Python process per run, as an unprivileged slot user,
                              driving Hermes Agent v0.23.4's AIAgent
                              → the Claude API (real models), OpenRouter, or the built-in mock model
```

| Part                                     | What it does                                                                                         | Start reading at                                                                                                               |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `packages/contracts`                     | Shared zod schemas and types: task, check and config definitions, the runner protocol, API responses | [definitions.ts](../packages/contracts/src/definitions.ts), [runner-protocol.ts](../packages/contracts/src/runner-protocol.ts) |
| `packages/stats`                         | Pure statistics, no I/O: paired comparison, verdict, detectable effect, pass^k                       | [index.ts](../packages/stats/src/index.ts)                                                                                     |
| `runner/`                                | The only Python: builds a Hermes `AIAgent` from a run spec and streams events                        | [hermes_runner.py](../runner/hermes_runner.py)                                                                                 |
| `apps/api` (API)                         | Catalog import, experiment planning and creation, reports, run detail                                | [main.ts](../apps/api/src/main.ts), [app.module.ts](../apps/api/src/app.module.ts)                                             |
| `apps/api` (worker)                      | Claims runs, sandboxes them, runs Hermes, scores, stores                                             | [worker.ts](../apps/api/src/worker.ts), [run-executor.ts](../apps/api/src/worker/run-executor.ts)                              |
| `apps/web`                               | The interface                                                                                        | [router](../apps/web/src/router/index.ts), [views](../apps/web/src/views)                                                      |
| `suites/`, `configs/`, `library/skills/` | Sample tasks, configs and the agency playbook skill, all plain files                                 | [suites/README.md](../suites/README.md)                                                                                        |

The API and the worker are one NestJS codebase with two entry points, run as two Compose services from one image. The worker has no network route to the API, only to the database and the internet.

## 3. The life of an experiment

Each step names the code that does it.

### 3.1 Start-up: the catalog is loaded from files

When the API starts it runs the database migrations ([migrate.ts](../apps/api/src/database/migrate.ts)). It then reads every suite, task, config and skill from disk, validates them against the schemas and upserts them with a content hash. This happens in [startup.service.ts](../apps/api/src/startup.service.ts), which calls [catalog-loader.ts](../apps/api/src/catalog/catalog-loader.ts) and [catalog.service.ts](../apps/api/src/catalog/catalog.service.ts). A file that doesn't match its schema stops the import with a precise error.

### 3.2 Planning: the estimate

The new-experiment form ([NewExperimentView.vue](../apps/web/src/views/NewExperimentView.vue)) calls `POST /api/experiments/estimate` as you edit. `estimate()` in [experiments.service.ts](../apps/api/src/experiments/experiments.service.ts) returns:

- the number of runs;
- the cost per arm, from the model's list price;
- the time;
- the smallest difference the design can detect ([planning.ts](../apps/api/src/experiments/planning.ts));
- warnings;
- a `blocker` when a paid model has no API key (the spend gate).

### 3.3 Creation: snapshot and queue in one transaction

`create()` freezes the exact tasks (with their files), both configs, the skills and the Hermes version into a **snapshot** on the experiment row. In the same transaction it inserts every run: tasks × trials × 2 configs, interleaved across configs and tasks. The `runs` table is the work queue, so an experiment and its work can never disagree, and editing a file later never changes what an experiment ran.

### 3.4 The worker claims a run

[scheduler.service.ts](../apps/api/src/worker/scheduler.service.ts) fills free slots. `claim()` in [run-store.ts](../apps/api/src/worker/run-store.ts) takes the next queued run in one SQL statement with `FOR UPDATE SKIP LOCKED`. It sets a fresh lease token, and only claims a run if the budget can cover it plus the runs already in flight.

- **Fencing:** every later write checks that lease token, so a worker that lost its lease cannot overwrite the new owner's work.
- **Heartbeat:** every 5 seconds the worker extends the lease, and the heartbeat also brings back any cancel request.

### 3.5 The sandbox

[run-executor.ts](../apps/api/src/worker/run-executor.ts) and [sandbox.ts](../apps/api/src/worker/sandbox.ts) create a private run directory owned by the slot's own OS user (uid 20000 + slot). It holds:

- `workspace/`, the task's starting files;
- `home/`, a throwaway Hermes home ([hermes-home.ts](../apps/api/src/runner/hermes-home.ts)). The config's skills are installed there, and when memory is on, the suite's scenario facts go into `MEMORY.md` and `USER.md`.

Platform code in `/app` is unreadable to slot users, so an agent cannot read check scripts or solutions.

### 3.6 Hermes runs the task

The worker spawns `hermes_runner.py` as the slot user ([hermes-runner.ts](../apps/api/src/runner/hermes-runner.ts)), writes the run spec to its stdin and reads events from file descriptor 3. The runner builds Hermes's `AIAgent` with the config's model, reasoning setting, toolsets and turn limit, then registers callbacks.

Before the first step it emits `treatment.checked`: did the skill appear in Hermes's skill index, and did the memory entries load unblocked? Then, while the agent works, the runner emits `model.call` (token usage and cost), `tool.started`/`tool.finished` and `reasoning`, and finally `run.finished` with the final reply and the full message list. The worker stores the events in batches as they arrive, which is why the inspector can follow a run live.

**The mock model.** For `mock` configs the worker hosts an OpenAI-compatible server ([mock-model-server.ts](../apps/api/src/mock-model/mock-model-server.ts)) and points Hermes at it. The scripted "agent" writes the task's reference solution through Hermes's own `write_file` tool, then replies with the reference answer ([mock-agent.ts](../apps/api/src/worker/mock-agent.ts)). A seeded error rate makes it skip a file in some runs: 5% for "careful", 40% for "sloppy". So a free experiment shows real, repeatable differences with real Hermes in the loop.

### 3.7 Scoring

When the agent stops, the worker:

1. kills every process the slot user left behind;
2. snapshots the workspace;
3. copies the task's check scripts in;
4. runs the checks as that same user ([checks.ts](../apps/api/src/scoring/checks.ts)).

Each check returns pass or fail, a score in [0, 1] and evidence. A run **passes** when every required check passes; its **score** is the weighted mean.

Provider and platform failures are classified separately as **errored** ([outcome.ts](../apps/api/src/worker/outcome.ts)), retried with backoff, and excluded from the statistics. Everything stored goes through redaction first ([redaction.ts](../apps/api/src/worker/redaction.ts)), so an API key echoed by the agent never reaches the database.

### 3.8 The report

[reports.service.ts](../apps/api/src/reports/reports.service.ts) computes the report from the stored runs on every request; nothing is cached. It works out:

1. each task's pass rate per config;
2. the paired comparison;
3. the verdict and the smallest difference this experiment could detect;
4. pass^k and flaky tasks;
5. cost, duration and turn comparisons;
6. per-check pass rates.

The UI ([ExperimentView.vue](../apps/web/src/views/ExperimentView.vue)) polls it every 2 seconds while the experiment runs and stops when it finishes.

## 4. The statistics, in plain words

- **The task is the unit.** Ten tasks run three times are not 30 independent samples. An agent that can't do a task fails it every time. So each task's trials are averaged first, and n is always the number of tasks.
- **Paired.** Both configs ran the same tasks, so the comparison is per task: candidate minus baseline. That removes "some tasks are harder" from the noise.
- **Interval and verdict.** The 95% confidence interval comes from a paired t-test on those differences ([stats](../packages/stats/src/index.ts)):
  - **Better** if the whole interval is above zero;
  - **Worse** if it is below;
  - otherwise **No detectable difference**, with the range it can't rule out;
  - **Not enough data** under 6 tasks.
- **How precise.** The report shows the smallest effect this experiment detects 80% of the time, and how many tasks a 10- or 20-point effect would need. More tasks help far more than more trials.
- **Reliability.** pass^k is the chance that all k trials pass. It is lower than the pass rate when an agent is inconsistent.
- **Honesty checks:**
  - An **A/A** experiment (the same config on both sides) should report no difference.
  - A sensitivity line shows whether counting errored runs as failures would change the verdict.
- **Validated:** the statistics tests match reference values computed with SciPy, and a simulation of the design is in `docs/analysis/power_sim.py`.

## 5. How it was reviewed

| What               | How                                                                                                                           | Record                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| The plan           | An engineering review, then an independent review against the brief, before any code                                          | [DESIGN.md](DESIGN.md) §2, [BUILD_PLAN.md](BUILD_PLAN.md)              |
| Hermes integration | A contract test that runs the real runner and real Hermes inside the image against the mock model                             | `apps/api/test/contract/`                                              |
| Platform behaviour | 14 end-to-end tests against Postgres and a real worker: the lifecycle, retries, cancel, budget, redaction                     | `apps/api/test/`                                                       |
| Every sample task  | A self-test proves each task's reference solution passes every check, using the real check engine                             | [suites.selftest.spec.ts](../apps/api/test/suites.selftest.spec.ts)    |
| Security           | A review that found a symlink path traversal in the check engine (fixed, with a test)                                         | `git log --grep scoring`                                               |
| The UI             | Two review rounds (design review plus automated detector, axe-core and keyboard checks) and two fix rounds                    | [reviews/2026-11-28-ui-review.md](reviews/2026-11-28-ui-review.md)     |
| The code           | A whole-repo code review; all 20 findings checked against the code, then fixed or listed as limits                            | [reviews/2026-11-28-code-review.md](reviews/2026-11-28-code-review.md) |
| Everything         | Four role-based reviews in parallel (hiring panel, staff engineer, evaluation science, product design), scored, then acted on | [reviews/2026-11-28-role-review.md](reviews/2026-11-28-role-review.md) |

The reviews were run as separate AI agent sessions, each given the code (or screenshots) and the brief but not my conclusions, so they read the work cold. Their scores are a structured way to find weaknesses, not outside validation; what counts is the findings and what I changed because of them, which each record lists.

## 6. Running it and watching what happens

```bash
docker compose up --build     # first build takes several minutes; then open http://localhost:8080
```

Without an `.env`, everything works on the free mock configs. Real models need `ANTHROPIC_API_KEY` in `.env` (or `OPENROUTER_API_KEY` for OpenRouter configs), and the spend gate blocks paid experiments until it exists.

**To watch a run end to end:**

```bash
docker compose logs -f worker     # claims, run starts and finishes, retries
docker compose logs -f api        # catalog sync, requests
docker compose exec db psql -U agent_evals -d agent_evals
```

Useful queries in `psql`:

```sql
-- The queue: what is waiting, running and done, per experiment
SELECT experiment_id, status, outcome, count(*) FROM runs GROUP BY 1, 2, 3 ORDER BY 1;

-- One run's trace, in the order it was stored
SELECT seq, type, left(payload::text, 120) FROM run_events WHERE run_id = '<run id>' ORDER BY id;

-- Why runs failed
SELECT check_id, count(*) FROM check_results WHERE NOT passed GROUP BY 1 ORDER BY 2 DESC;
```

In the UI you can watch the same things:

- the experiment's progress bar;
- task squares pulsing while their run is live;
- a run's trace filling in on the run page;
- the sidebar's worker status.

**Without Docker** (UI work only, no Hermes):

1. Start the database: `docker compose -f compose.yaml -f compose.dev.yaml up -d db`.
2. Run the API and a worker natively, the worker with `AGENT_RUNNER=simulated`.
3. Run `pnpm --filter @agent-evals/web dev` and open `http://localhost:5173`.

The simulated runner plays the mock model's scripts without Hermes.

## 7. How the demo goes

About seven minutes. It follows the five requirements in order, then the real result.

1. **The question** (30 s). "We changed the agent. Did it get better, and how sure are we?" Start on the Overview: its five-step strip is the brief's five requirements, the Results chart shows every experiment's verdict on one scale, and Next steps shows where a newcomer goes first.
2. **Tasks and scoring** (60 s), requirement 1.
   - Tasks: "What a task is" takes one real task apart: instructions, starting files, checks, and how checks become a pass.
   - Open it, _De-duplicate a merged contacts export_, to show the check script and the reference solution.
   - Below, every suite lists its tasks with what each one measures; the "Adding a task" guide shows tasks are plain files.
3. **Configs** (60 s), requirement 2.
   - Configs → _Haiku baseline_ → Duplicate and edit.
   - Add the agency-playbook skill.
   - The side panel shows the single change from the original config.
4. **Plan and run** (60 s), requirement 3.
   - New experiment, mock careful vs sloppy.
   - The estimate shows runs, cost ("Free"), time and the detectable difference, including the power warning.
   - Write the hypothesis and start.
   - The progress bar and task squares fill in live.
5. **The verdict** (90 s), requirement 4.
   - The verdict sentence, the interval chart and the hatched band of effects too small to detect.
   - The explanation, then cost beside quality in the metrics table.
   - Open the A/A check to show the platform does not invent differences.
6. **Why a run failed** (90 s), requirement 5.
   - Tasks tab → filter Improved → a red square → the run page.
   - The failed check's evidence first ("contacts_clean.csv was not written").
   - The trace (no write call), the final reply that claims success, and the files diff.
   - "Same trial on candidate" shows the passing run. J/K steps through runs.
7. **The real experiment** (60 s). Haiku vs Sonnet on real tasks, after the paid run is approved: the verdict, the cost difference, and one run that explains it.
8. **Close** (30 s). The architecture diagram above, and the known limits.

## 8. What is not done yet

- **Verification:** the full Docker run with real Hermes on the mock model, and the Playwright smoke test against it.
- **Phase 3, the paid experiments:** pilot, then E0–E3 under the $20 cap, on the Claude API.
- **Phase 4, the write-up:** the README, `docs/LIMITS.md`, `docs/COSTS.md`, the pre-registration in `docs/EXPERIMENT.md` and a CI workflow are written. Still to come: the results in `docs/EXPERIMENT.md`, measured costs, the bundled results in `results/`, and the video.
- **Planned, not built** (listed in [DESIGN.md](DESIGN.md) §19):
  - the `pnpm rescore` command;
  - OpenAPI docs;
  - a per-model rate limiter;
  - links from check evidence to trace steps.
