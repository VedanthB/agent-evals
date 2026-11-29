# Walkthrough

A guided tour for someone new to the project: what was asked, what was built, how a run moves through the system, how it was reviewed, and how the demo goes. Links open the files they name. For the full design and the reasons behind each decision, read [DESIGN.md](DESIGN.md).

## A one-minute example

Give Hermes a fictional contacts CSV and ask it to normalize the phone numbers. That is a **task**.
The task also tells the grader what the finished file must contain. A **suite** is the group of
tasks you can select together.

An **agent setup** is a saved recipe for starting Hermes. It selects a model and supplies the
tools, skills, memory setting, and turn limit. Saving the setup creates a catalog entry. The
worker starts a fresh Hermes agent for each **run**.

An **experiment** gives two setups the same selected tasks. With one task and three trials per
setup, it queues six runs. The grader checks each result. The report compares the paired
pass rates, shows their uncertainty and cost, and links to the evidence for each trial.

The **Experiments** page shows saved results. The four included reports cover calibration,
adding a skill, turning on memory, and changing the model.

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

## 2. How a reviewer can verify the requirements

| HighLevel requirement                                          | Evidence to open                                                                                                                                                                                                         |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Define tasks and scoring                                       | **Tasks → Add task** saves a prompt, optional input and a required check. Select an existing suite or create one within the form. The phone number task shows the prompt, starting CSV, reference output and grader.     |
| Define agent configurations                                    | **Agents** shows Haiku 5.5 and Sonnet 5.5 in their standard configurations, plus Haiku with the agency playbook and Haiku with client memory. Each exposes its settings.                                                 |
| Run tasks under both configurations                            | **Plan experiment → Test client memory** fills an editable plan. Ten tasks with three trials per setup give 60 isolated runs. The final **Start experiment** confirmation queues them when a provider key is configured. |
| Show which configuration is better and how confident we can be | In the E2 report the pass rate rises by about 57 points with a 95% interval of roughly 23 to 90. The E3 report shows an equally important outcome when both models reach 100% and the candidate costs more.              |
| Explain why an individual run passed or failed                 | Open an E2 candidate trial on booking conflicts. The grader shows which IDs were missed. The trace, workspace and paired baseline provide the evidence.                                                                  |

For the **operator**, the useful starting point is a visible prompt, file and check, followed by a plan that clearly names the change and quotes a budget. For an **engineering reviewer**, the proof comes from frozen inputs, the same task on both sides, actual Hermes runs, deterministic checks and a paired analysis. For the **hiring review**, the README and one-command startup make the same saved evidence accessible with no provider key. The video is a separate deliverable in the brief.

The 30 tasks in the original suites are authored examples of agency work. **CRM data & scheduling** covers general work like contact cleanup, pipeline calculations and calendars. **Agency rules & writing** tests whether the model uses the playbook for tasks like SMS follow-ups, campaign naming and CRM tagging. **Client facts & preferences** tests whether the model applies current client facts to bookings, fees and replies. The input data is synthetic. These groups were designed to measure distinct behaviors, and the files and pass rules were frozen before the registered comparisons.

### Why these suites exist

Anyone using this single-user local workspace can create a suite. Use **Tasks → Add task** when
you already know what to test. Choose an existing suite, or use **Create suite** in the form
to save a new group without losing the task draft. To name the group first, use **Tasks → Create suite**. The primary action takes you to Add task with the new group selected. An empty
suite can be saved for later and needs a task before an experiment can use it.

HighLevel asked for a sample task set and gave model, skill and memory changes as motivating
examples. We chose the CRM setting, the three groups and all 30 task definitions. Those are
product and evaluation choices for this submission.

A **suite** selects related tasks and provides a default task timeout and optional starting memory.
A **task** supplies one prompt, its input files and the checks that determine a pass. The **agent
setup** chooses the model, tools, skills and whether memory is enabled. For every trial, the
worker prepares a fresh Hermes home and workspace from the experiment snapshot. It copies the task's
starting files into that workspace, installs the selected skills and loads the suite's saved memory
into Hermes's `MEMORY.md` (and `USER.md` when supplied) for memory-enabled runs.
After Hermes returns, the platform scores the reply and files with the saved checks. Each trial
starts again from the snapshot, with a fresh workspace and the same saved starting facts.

## What was built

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

[scheduler.service.ts](../apps/api/src/worker/scheduler.service.ts) fills free slots. `claim()` in [run-store.ts](../apps/api/src/worker/run-store.ts) locks the next eligible experiment with `FOR UPDATE SKIP LOCKED` and rechecks the available budget before claiming a run. The reservation adds the new run’s own setup estimate to recorded spend and the estimates of runs already in flight. Each claim receives a fresh lease token.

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

Without an `.env`, the saved paid results are still available to explore. Real models need `ANTHROPIC_API_KEY` in `.env` (or `OPENROUTER_API_KEY` for OpenRouter configs), and the spend gate blocks paid experiments until it exists.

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

### Proposed Zoom script for review

Target **about three minutes**. Use one real booking task throughout the walkthrough.
The included E2 report loads with its saved runs and files on a fresh local install.

| Time | On screen                                                                                                                                                         | Say                                                                                                                                                                                                                                                                                                                                              |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0:00 | **Overview**                                                                                                                                                      | “I built an evaluation platform for Hermes Agent. It lets you give two setups the same work, test a change, and see what happened in each run. I’ll show that by testing whether client memory helps with booking requests.”                                                                                                                     |
| 0:20 | **Tasks → Client facts & preferences → Route booking requests to the right stylist**. Open **Inputs**, then **Grading**. Point to **Add task** on the suite page. | “A suite groups related tasks. This task gives Hermes fictional booking requests and asks it to produce a CSV with the right stylist for each request. The prompt and input files go to Hermes. The grader checks the finished CSV against the same rules for both setups. I can define a new task with a prompt, a file, and a pass rule here.” |
| 0:55 | **Agents → Claude Haiku 5.5 · Client Memory**. Show the model and Memory setting. Point out **New agent setup**.                                                  | “An agent setup is a saved recipe for starting Hermes. It selects the model, tools, skills, and whether to load memory. In this experiment both setups use Haiku. The candidate starts with the suite’s saved client facts.”                                                                                                                     |
| 1:20 | **Overview → Try the memory experiment plan**. Show the two setups, selected suite, trials, and estimate.                                                         | “Here’s how I set up the comparison. I pick the reference setup and the version I’m testing, then choose the same tasks for both. Ten tasks, three trials each, and two setups gives 60 runs. The planner shows the run count and estimated cost before launch.”                                                                                 |
| 1:55 | **Overview → Open memory report**. Point to the verdict and interval, then the **Matched trial**.                                                                 | “On these ten tasks, the pass rate rose from zero to about 57 percent with memory. The 95% interval puts the improvement between about 23 and 90 percentage points. That’s evidence for this benchmark, with a wide range for the size of the effect.”                                                                                           |
| 2:25 | Open the matched **Baseline** run. Show its failed check. Follow **Same trial with candidate** and open **Files**.                                                | “Here’s why one result changed. The baseline didn’t produce the required assignments file. The candidate produced it and passed the check for the same task and trial. I can open its tool trace, final reply, and output CSV.”                                                                                                                  |
| 2:55 | Back to the report.                                                                                                                                               | “Vue is the interface and NestJS saves the plan in PostgreSQL. A worker starts a fresh Hermes session for each run, applies the deterministic checks, then saves the trace and files for this report.”                                                                                                                                           |

This rehearsal uses the saved report. During the planner segment, stop at the estimate.
The earlier captioned walkthrough shows a previous UI build.

## 8. Future work

- **Planned, not built** (listed in [DESIGN.md](DESIGN.md) §19):
  - the `pnpm rescore` command;
  - OpenAPI docs;
  - a per-model rate limiter;
  - links from check evidence to trace steps.
