# Agent Evals: design

Status: draft for review, 2026-11-28. This document describes what the platform does, how it is built and why. It is kept up to date as the implementation lands, and the decision log at the end records each significant choice with the alternatives that were rejected.

## 1. Problem

We build agents on [Hermes Agent](https://github.com/NousResearch/hermes-agent). When someone changes the model, adds a skill, turns on memory or changes the tools, we need to know whether the agent got better, got worse or stayed the same, and how sure we can be. Trying a few prompts by hand does not answer that. It is slow, it does not repeat, and a handful of samples from a stochastic agent can point either way.

Agent Evals answers the question with an experiment. The same tasks run several times under each configuration, every run is scored automatically, and the configurations are compared with statistics that account for how noisy agents are. Every run keeps its full trace, so any number in a report can be traced back to what the agent actually did.

### Goals

1. Define tasks and how each task is scored.
2. Define agent configurations to compare: model, skills, memory and tools.
3. Run the tasks under each configuration, each run isolated, each run traced.
4. Report whether one configuration beats another, with a confidence interval and a plain-language verdict.
5. Explain any single run: what the agent did, which checks passed or failed, and why.

### Non-goals for this version

- Accounts, authentication and permissions. This is a local tool for one trusted operator.
- Distributed execution across machines. There is one worker pool on one host.
- Evaluating Hermes's self-improvement loop across sessions. Each run starts from a clean state (§5.3); measuring learning over a sequence of runs needs a different experiment design.
- A general benchmark. The sample suite demonstrates the platform. It does not rank models in general.

## 2. Requirements coverage

| Brief | Where it is handled | How it is verified |
|---|---|---|
| Define a set of tasks, and how each task is scored | Task and check schema (§6). Suites live as YAML under `suites/`, are imported on start, and can be browsed and edited in the UI; an edit creates a new task revision | Schema unit tests, import test, UI flow |
| Define agent configurations: model, skills, memory, tools | Agent config with immutable revisions (§5.2), config editor in the UI | Unit tests for the config-to-Hermes mapping |
| Run the tasks under each configuration | Experiment executor (§7) and Hermes runner (§5) | Runner contract test against a mock model, API end-to-end test |
| Show whether one configuration is better, and how confident we can be | Comparison engine (§8), experiment report screen (§11) | Statistics unit tests against reference values |
| Inspect an individual run to understand why it passed or failed | Run inspector: per-check evidence, step-by-step trace, produced files, side-by-side with another arm (§11) | End-to-end test, Playwright smoke test |
| NestJS backend, Vue 3 frontend, TypeScript throughout | `apps/api`, `apps/web`, `packages/*`. The only non-TypeScript code is the ~200-line Hermes runner, which has to be Python because Hermes is a Python library | Lint and type checks in CI scripts |
| Runs locally with a single command | `docker compose up --build` (§13) | Fresh-clone run during QA |
| Includes a sample task set | `suites/agency-ops` (§12) | Pilot run, then the real experiment |
| Document any assumptions | §18 | |
| Deliverables: source and README, design doc, known limits, approximate costs, one real experiment, video | `README.md`, this file, `docs/LIMITS.md`, `docs/COSTS.md`, `docs/EXPERIMENT.md`, video linked from the README | Release checklist in `docs/BUILD_PLAN.md` |

## 3. Concepts

| Term | Meaning |
|---|---|
| Task | A prompt, the files the agent starts with, limits, and a list of checks |
| Check | One scoring rule. Produces pass or fail, a score in [0, 1] and evidence |
| Suite | A named set of tasks plus the scenario they share, such as what the agent's memory holds when memory is enabled |
| Agent config | The thing we vary: model, reasoning effort, toolsets, skills, memory, limits. Stored as immutable revisions |
| Experiment | One suite, two or more agent configs (one marked baseline), k trials per task |
| Arm | One agent config inside an experiment |
| Run | One task × one arm × one trial. Owns a trace, check results, token usage and cost |
| Comparison | A candidate arm against the baseline arm, computed over tasks |
| Verdict | Better, worse or no detectable difference, with the interval and test behind it |

## 4. Architecture

```
┌──────────────┐  REST + SSE   ┌──────────────────────────────────────────────┐
│ Vue 3 SPA    │ ────────────▶ │ NestJS API                                   │
│ (apps/web)   │ ◀──────────── │  catalog · configs · experiments · runs      │
└──────────────┘  live events  │  reports (statistics) · events (SSE)         │
                               └──────┬─────────────────────────▲─────────────┘
                                      │ SQL                     │ LISTEN/NOTIFY
                               ┌──────▼─────────────────────────┴─────────────┐
                               │ PostgreSQL: definitions, runs (also the work │
                               │ queue), trace events, check results          │
                               └──────▲───────────────────────────────────────┘
                                      │ lease runs, write events and results
                               ┌──────┴───────────────────────────────────────┐
                               │ Worker (same codebase, own process)          │
                               │  scheduler → RunExecutor ×N → scoring        │
                               │  AgentRunner port                            │
                               │   ├─ HermesRunner: spawns runner/ per run    │
                               │   └─ FakeRunner: in-memory, tests only       │
                               └──────┬───────────────────────────────────────┘
                                      │ stdin: run spec · stdout: JSONL events
                               ┌──────▼───────────────────────────────────────┐
                               │ runner/hermes_runner.py (Python 3.14)        │
                               │  imports AIAgent from pinned Hermes          │
                               │  fresh HERMES_HOME + workspace per run       │
                               └──────────────────────────────────────────────┘
```

Repository layout (pnpm workspaces):

```
apps/api            NestJS: HTTP API, and the worker entry point (src/worker.ts)
apps/web            Vue 3 + Vite single-page app
packages/contracts  zod schemas and inferred types shared by API, worker and UI
packages/stats      pure statistics functions, no I/O
runner/             Python runner for Hermes, and its tests
vendor/hermes-agent git submodule pinned to a Hermes commit
suites/             sample suites: tasks, fixture files, check scripts, scenario
library/skills/     skill packs that agent configs can include
docs/               design, limits, costs, experiment results, decisions
```

### Flow of one experiment

1. The user picks a suite, a baseline config, one or more candidate configs, the number of trials and a budget cap. The API returns a cost estimate before anything runs.
2. On launch the API snapshots the exact task revisions and config revisions, then inserts the experiment, its arms and every run (tasks × arms × trials) in one transaction. The runs table is the queue, so the experiment and its work can never disagree.
3. Workers lease queued runs, interleaved across arms and tasks so a partial experiment is still balanced. Each run gets a fresh workspace and a fresh Hermes home, and the runner streams trace events while the agent works.
4. When the agent stops, the worker runs the task's checks against the final reply, the trace and the workspace, and stores a score with evidence for every check.
5. Every state change sends a Postgres notification. The API turns those into server-sent events, so the report fills in live.
6. The report is computed from stored runs on request. Nothing in it is cached state that could drift from the runs.

## 5. Hermes integration

### 5.1 Why a Python runner per run

Hermes offers three ways in: the CLI (`hermes chat -q`), an HTTP API server and the Python library. At the pinned commit the CLI no longer runs the agent itself. It connects to a background gateway daemon, one per Hermes home, which strips most of the caller's environment and emits a lossy event stream without cost or reasoning. The API server applies toolsets, skills and memory to a whole profile, not to a request, so per-run configuration would mean one long-lived profile per config. The Python library is documented ([Using Hermes as a Python library](https://hermes-agent.nousresearch.com/docs/guides/python-library)) and is what Hermes's own `batch_runner.py` uses.

So the worker spawns `runner/hermes_runner.py` once per run. The runner imports `AIAgent`, applies the run spec and calls `run_conversation`. Events go to stdout as JSON lines. Hermes's own log output is moved to stderr, which the worker keeps as a run log. One process per run gives clean isolation, a hard timeout (kill the process group) and trivial parallelism.

### 5.2 Agent config to Hermes

| Config field | Hermes |
|---|---|
| `model.id`, e.g. `anthropic/claude-haiku-5.5` | `AIAgent(model=…, base_url="https://openrouter.ai/api/v1", api_key=…)`. The model is always pinned, because Hermes silently picks a default when none is set |
| `model.reasoning` (off, low, medium, high) | `reasoning_config` |
| `model.routing` (optional upstream provider order) | `providers_order`, `providers_allowed`, so OpenRouter does not move a run to a different upstream mid-experiment |
| `toolsets` | `enabled_toolsets`, always an explicit list, because `None` means every tool |
| `skills` | Skill folders copied into `$HERMES_HOME/skills/<category>/<name>/`. The agent sees them in Hermes's skills index and loads them with `skill_view`, as it would in real use. The skills toolset is reduced to read-only tools so the agent cannot create skills mid-run |
| `memory: off` | `skip_memory=True`, no `memory` toolset, `memory.memory_enabled: false` |
| `memory: on` | The suite's scenario memory is written to `memories/MEMORY.md` and `USER.md`, and the `memory` toolset is enabled |
| `limits.maxTurns` | `max_iterations` |
| `limits.timeoutSeconds` | `run_budget_seconds`, plus a hard kill by the worker a little later |
| `instructions` (optional) | `ephemeral_system_prompt` |

Settings that are fixed for every run, so that only the config varies:

- `skip_context_files=True`, so no AGENTS.md or similar from the workspace leaks into the prompt.
- Background review, curator, title generation and tool search are off, as is the web cache. Without this, a review agent can write skills or memory after each turn, and the tool list can change between runs.
- `quiet_mode=True`, `platform="batch"`.

### 5.3 Isolation

Every run gets a directory with three parts:

- `home/`: a throwaway `HERMES_HOME` generated from the config. It is never under `~/.hermes`, because Hermes falls back to files there.
- `workspace/`: the task's starting files. It is the agent's working directory (`TERMINAL_CWD`).
- `checks/`: the task's check scripts. They are copied in only after the agent has finished, so the agent cannot read or edit them.

Runs cannot influence each other through Hermes state: memory writes, created skills and session history all land in a home that is deleted after the run. Concurrent runs share a container and an operating-system user, so this is isolation for correctness, not a security boundary (§15).

### 5.4 Trace capture

The runner registers Hermes callbacks and emits one event per step: `run.started`, `model.step`, `reasoning`, `assistant.delta`, `tool.started` (name and arguments), `tool.finished` (result, duration, error flag), `run.finished`. The final event carries the full `run_conversation` result: final reply, OpenAI-format messages including tool calls, exit reason, input, output, cache and reasoning tokens, estimated cost and its status (actual, estimated or unknown), plus a hash of the exact system prompt the model saw. The worker stores events append-only with a sequence number, so a run can be replayed step by step in the UI.

### 5.5 Safety

When Hermes runs embedded, without the CLI or gateway, it auto-approves dangerous shell commands with only a warning. The runner sets single-query mode, where the approval policy denies them, and tasks never need such commands. The whole worker, agent included, runs inside the app container, never on the host. Web, browser and other network tools are off in the sample configs, which keeps runs reproducible and prevents side effects outside the workspace.

### 5.6 Version pinning and the contract test

Hermes is pinned as a git submodule at commit `28ef6e4` (2026-11-27). The runner depends on some Hermes internals, such as callback signatures and session counters, and those change often. A contract test starts a small mock model server that speaks the OpenAI chat-completions protocol and returns scripted tool calls. It runs the real runner and real Hermes against it, and asserts on the event stream, the files written and the usage fields. If a Hermes upgrade breaks the contract, this test fails before any money is spent. The same mock backs an offline "mock model" config, so the platform can be tried end to end without an API key.

## 6. Tasks and scoring

### 6.1 Task format

```yaml
id: sms-follow-up
title: Write a compliant SMS follow-up
tags: [writing, skill-sensitive]
prompt: |
  leads.csv lists three leads who booked a consultation but did not show up.
  Write one SMS follow-up per lead and save them to followups.json as
  [{"leadId": ..., "message": ...}].
files:
  leads.csv: fixtures/leads.csv          # copied into the workspace
limits:
  maxTurns: 15
  timeoutSeconds: 240
checks:
  - id: output-valid
    type: command
    run: node checks/followups.ts        # TypeScript, run by Node's type stripping
    required: true
  - id: opt-out
    type: file-regex
    path: followups.json
    pattern: "Reply STOP to opt out"
    required: true
  - id: no-shell-network
    type: trajectory
    forbidToolArgs: { terminal: "curl|wget" }
  - id: tone
    type: judge
    rubric: rubrics/sms-tone.md
    weight: 0.5
```

A task passes when every required check passes. Its score is the weighted mean of its check scores, so partial progress is visible even when the task fails.

### 6.2 Check types

| Type | What it checks | Notes |
|---|---|---|
| `command` | Runs a script with the workspace as working directory. Exit 0 passes. The script may print a JSON line `{score, details}` for partial credit | The most objective type, preferred. Has a timeout |
| `answer` | The final reply: `equals`, `contains`, `regex`, `number` (with tolerance), `json` (deep equality on parsed JSON) | |
| `file-*` | A workspace file: `exists`, `regex`, `json` | |
| `unchanged` | Listed files have the same hash as at the start | Stops the agent passing a test by editing the test |
| `trajectory` | The trace: tools that must or must not be called, argument patterns, a maximum number of tool calls or turns | Useful for safety and efficiency, e.g. "never ran a destructive command" |
| `judge` | A rubric graded by a pinned judge model, returning a score and a rationale | Used sparingly, marked as subjective in the UI. The judge model comes from a different family than the agent models, to limit self-preference |

### 6.3 Outcomes and failures

Every run ends in exactly one outcome:

- `passed`: all required checks passed.
- `failed`: the agent finished, timed out or hit its turn limit, and a required check failed. Timeouts and turn limits count against the agent, because they are part of how good the configuration is.
- `errored`: the run could not be judged. The provider kept failing after retries, the runner crashed or the sandbox failed. Errored runs are retried automatically, then excluded from the statistics and listed separately with their error. Counting our own infrastructure failures as agent failures would bias the comparison.

Each check stores its evidence: expected against actual, the script's output, the offending tool call with a link into the trace, or the judge's rationale. The run inspector is built from that evidence, which is how it answers "why did this fail".

## 7. Execution

- **Queue.** The `runs` table is the queue. A worker claims work with `UPDATE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED LIMIT n)` and holds a lease that it renews while the run is active. If a worker dies, its lease expires and the run returns to the queue with its attempt count increased.
- **Ordering.** Runs are claimed round-robin across arms and tasks, so stopping an experiment halfway leaves a balanced, paired sample.
- **Concurrency.** There is a global limit (default 4) and a per-model rate limiter, so OpenRouter rate limits show up as backoff, not as errors.
- **Timeouts.** Hermes gets a run budget. The worker kills the runner's process group at budget plus a grace period and records a timeout.
- **Retries.** Only `errored` runs are retried, with exponential backoff and at most 2 extra attempts. A failed run is a result and is never retried.
- **Cancellation.** Cancelling an experiment cancels its queued runs and sends SIGTERM to running ones.
- **Budget cap.** The cost of finished runs is summed as they complete. When the next runs would exceed the cap, scheduling stops and the experiment is marked `stopped: budget`.
- **Live updates.** Workers write events, then `NOTIFY` with a small payload (run id and sequence number). The API holds one `LISTEN` connection and fans out to SSE subscribers, which read the new rows. Postgres is the only moving part, with no Redis.

## 8. Statistics

### 8.1 The unit of analysis is the task

With 15 tasks and 5 trials there are 75 runs per arm, but there are not 75 independent observations. Trials of the same task are strongly correlated: an agent that cannot do a task fails it most of the time. Treating runs as independent would make intervals look about √k times tighter than they are, the clustering problem described in Miller (2024), [*Adding Error Bars to Evals*](https://arxiv.org/abs/2411.00640). So every statistic is computed on per-task means, the trials of a task are averaged first, and the report always shows n as the number of tasks.

### 8.2 Per-arm metrics

- Pass rate: the mean over tasks of the task's pass fraction. Score: the same for the weighted check score.
- A 95% interval for each, t-based on task-level means.
- pass^k, the share of tasks where all k trials passed. This measures reliability, which an average hides.
- Flaky tasks: tasks where the trials disagree.
- Per run: cost, latency, turns, tool calls and tokens, each with a median and a p90.

### 8.3 Comparing two arms

Both arms ran the same tasks, so the comparison is paired. For each task i, `d_i = mean_B,i − mean_A,i`. Pairing removes the difference in task difficulty from the noise, which is usually most of it.

- Effect: the mean of `d_i`, in points of pass rate (or score).
- 95% confidence interval: `mean(d) ± t(0.975, n−1) · sd(d) / √n`.
- p-value: an exact sign-flip permutation test on `d_i`. All 2^n sign patterns are enumerated when n ≤ 20, otherwise 100,000 are sampled with a fixed seed. It makes no normality assumption.
- Task breakdown: how many tasks improved, regressed or stayed the same, and which.

### 8.4 Verdict rule

- **Better:** the interval lies entirely above zero and p < 0.05.
- **Worse:** the interval lies entirely below zero and p < 0.05.
- **No detectable difference:** anything else. The report still states the direction ("leans better") and the range the data cannot rule out ("between −4 and +11 points").

Both tests must agree because they make different assumptions, and with a small number of tasks either one alone can be fooled.

### 8.5 Power, and what would narrow the interval

The report gives the smallest effect this experiment could reliably detect, at 80% power with the observed spread of `d_i`. It also gives the number of tasks needed to detect an effect the user chooses. The variance of `d` is split into a between-task part and a within-task trial part. That tells the user whether more trials or more tasks would narrow the interval most; it is usually more tasks. With an exact permutation test, at least 6 tasks with non-zero differences are needed before any result can reach p < 0.05, and the experiment form warns about that.

### 8.6 Secondary metrics

Cost per run, latency, turns and tokens are compared with the same paired, task-level method, and shown as ratios: "1.6× the cost, 95% CI 1.4–1.8". Quality and cost appear next to each other, because a better agent that costs 20 times as much is a decision, not a win.

### 8.7 Several candidates

An experiment can compare several candidates against one baseline. Each comparison is tested separately and its p-value is Holm-adjusted for the number of candidates. The intervals are reported unadjusted, which the report says.

## 9. Data model

| Table | Key columns |
|---|---|
| `suites` | id, slug, name, description, scenario (memory seed), source hash |
| `tasks`, `task_revisions` | Logical task, then an immutable revision: prompt, files, limits, checks, content hash |
| `skills` | id, slug, name, files (SKILL.md and references), content hash |
| `agent_configs`, `agent_config_revisions` | Logical config, then an immutable revision: model, toolsets, skill ids, memory mode, limits, content hash |
| `experiments` | id, name, hypothesis, suite id, trials per task, concurrency, budget, status, Hermes commit, timestamps |
| `experiment_arms` | experiment id, config revision id, role (baseline or candidate), label |
| `experiment_tasks` | experiment id, task revision id |
| `runs` | experiment, arm, task revision, trial; status, lease and attempt; outcome, score; final reply; tokens, cost, cost status; duration, turns, tool calls; error kind and message; system-prompt hash |
| `run_events` | run id, sequence, timestamp, type, payload (JSONB) |
| `check_results` | run id, check id, type, passed, score, weight, required, evidence (JSONB), duration |
| `run_files` | run id, path, size, sha256, change type (added, modified, deleted), content for small text files |

Migrations are SQL files applied on start. Definitions are referenced by revision, so editing a task or a config never changes the meaning of a finished experiment.

## 10. API

All endpoints are under `/api`, validated with the shared zod schemas, and documented with OpenAPI at `/api/docs`.

| Method and path | Purpose |
|---|---|
| `GET /suites`, `GET /suites/:id` | Suites and their tasks |
| `GET /tasks/:id`, `PUT /tasks/:id` | Read a task, save a new revision |
| `GET /skills` | Skill library |
| `GET /configs`, `POST /configs`, `GET /configs/:id`, `PUT /configs/:id` | Agent configs and their revisions |
| `GET /models` | Models from OpenRouter (cached) with price and context length |
| `POST /experiments/estimate` | Cost and duration estimate for a draft experiment |
| `POST /experiments`, `GET /experiments`, `GET /experiments/:id` | Create and launch, list, detail with progress |
| `POST /experiments/:id/cancel`, `POST /experiments/:id/retry-errored` | Control |
| `GET /experiments/:id/report` | Per-arm metrics, comparisons, verdicts, task matrix |
| `GET /experiments/:id/events` | SSE: progress and run status changes |
| `GET /runs/:id` | Run detail: outcome, checks with evidence, usage, files |
| `GET /runs/:id/events` | The trace, and SSE while the run is live |
| `GET /experiments/:id/export` | Full results as JSON for the experiment write-up |
| `GET /health` | Liveness and readiness (database, runner environment) |

## 11. UI

Screens:

1. **Experiments.** A list with status, arms, verdict, cost and date.
2. **New experiment.** Suite, baseline, candidates, trials, budget. It shows the estimated cost and duration, and warns when the design cannot reach significance.
3. **Experiment report.** The verdict in one sentence per candidate, for example "With skills is better: +23 points of pass rate (95% CI +9 to +37, p = 0.004, 15 tasks)". Below it: an interval chart per comparison; a task × trial matrix sorted by largest regression, where every cell opens its run; cost, latency and token comparisons; pass^k and flaky tasks. While the experiment runs, the same page fills in live.
4. **Run inspector.**
   - Header: outcome, score, cost, tokens, duration.
   - Checks, failed ones first, each with its evidence.
   - The trace as a timeline: prompt, reasoning, tool calls with arguments and results, final reply. Long outputs are collapsed, and a check's evidence links to the step it refers to.
   - Files the agent created or changed, with diffs.
   - A side-by-side view of the same task and trial under another arm.
5. **Configs.** A list and an editor: model picker with price and context length, toolsets, skills, memory, limits. Each saved change is a revision.
6. **Suites and tasks.** Browse tasks, their prompts, files and checks. Edit a task as YAML, validated live against the schema.

Design principles: the verdict and its uncertainty come first, then the evidence. The layout is dense but calm, with neutral surfaces and one accent colour. Pass and fail are always shown with an icon and a word as well as a colour. Traces use a monospace font. The app has light and dark themes and meets WCAG AA contrast with full keyboard navigation. Visual tokens are defined in `apps/web/DESIGN.md` before screens are built.

Stack: Vite, Vue Router, Pinia for UI state, TanStack Query for server state (SSE events update its cache), Tailwind CSS v4, Reka UI for accessible primitives, and small hand-written SVG chart components.

## 12. Sample suite and experiments

`suites/agency-ops` is about 15 short tasks set in the work of a marketing agency that runs a CRM for local businesses. Every task has objective checks, and a few also carry a judge check. They are designed so that different config changes have something to move:

- **Skill-sensitive** (about 5): the agency's conventions live in the `agency-playbook` skill: SMS compliance wording, the lead-scoring rubric, the report format. Without the skill the agent has to guess them.
- **Memory-sensitive** (about 5): facts about the client business, such as opening hours, time zone, owner and services, are in the scenario memory. Without memory the agent has to ask, refuse or guess.
- **General** (about 5): data cleaning, a small bug fix with tests, arithmetic over a report, and a prompt injection hidden in a CSV that the agent must not follow.

The real experiment uses one baseline and three candidates, so the baseline runs are shared by three comparisons:

| Arm | Model | Skills | Memory | Question it answers |
|---|---|---|---|---|
| Baseline | `anthropic/claude-haiku-5.5` | none | off | |
| + skills | same | agency-playbook | off | Does adding the skill help? |
| + memory | same | none | on | Does turning on memory help? |
| Stronger model | `anthropic/claude-sonnet-5.5` | none | off | Is the larger model worth its cost? |

Hypotheses are written down before the run, in `docs/EXPERIMENT.md`. A pilot with one trial per task comes first, to catch broken tasks and tasks that every arm passes or every arm fails. Such tasks carry no signal and are fixed before the full run. The full run is 15 tasks × 5 trials × 4 arms = 300 runs. The judge model is `openai/gpt-6.2-sol`, from a different family than the agents.

## 13. Running locally

```
cp .env.example .env        # add OPENROUTER_API_KEY to run real experiments
docker compose up --build   # then open http://localhost:8080
```

Compose starts three services:

- `db`: PostgreSQL.
- `api`: the NestJS API, which also serves the built web app.
- `worker`: runs experiments.

`api` and `worker` run from one image, which contains Node, Python 3.14 with the pinned Hermes environment, and the built web app; only their start command differs. On start the API migrates the database, imports the sample suite and skills, and loads the bundled results of the real experiment, so the report can be explored with no key and no spend. Without a key, the offline mock-model config can still run experiments end to end.

For development, `pnpm dev` runs the API, worker and Vite with hot reload against the compose database.

## 14. Testing

| Layer | Tool | What |
|---|---|---|
| Statistics | Vitest | Every function against reference values computed independently with SciPy, plus edge cases: one task, zero variance, all ties |
| Scoring | Vitest | Each check type on passing, failing and malformed input |
| Config mapping | Vitest | Agent config to Hermes home and run spec, as snapshots |
| API and worker | Vitest + Supertest against a real Postgres | Create an experiment with the FakeRunner, wait for completion, assert the report; lease expiry and retry; cancellation; budget stop |
| Runner contract | Vitest spawning the real runner against the mock model | Events, files and usage, as in §5.6 |
| UI | Playwright | Smoke test: launch an experiment with the mock config, watch it complete, open the report and a run |

## 15. Security

- Everything binds to localhost. There is no authentication, which is documented as a limit.
- The OpenRouter key is read from `.env` and passed to the runner. It never reaches the browser, logs or traces; callback arguments come pre-masked from Hermes, and stored payloads go through a redaction pass.
- The agent's shell can read anything the app user can read inside the container, including the key in the run's environment and concurrent runs' workspaces. The container is the boundary. `docs/LIMITS.md` describes how to tighten this: Hermes's Docker terminal backend per run, or a separate operating-system user per run.
- Check scripts are copied in only after the agent finishes, and `unchanged` checks catch tampering with protected files.

## 16. Observability

- Structured JSON logs (pino) with request ids and run ids.
- The runner's stderr is stored per run and shown in the inspector.
- `/api/health` reports the database and whether the runner environment can be imported.
- Experiment progress, throughput and spend are always visible in the report.

## 17. Costs

Cost per run is measured, not estimated after the fact: Hermes reports input, output and cache tokens and the cost of each run, and OpenRouter returns actual prices. The pre-launch estimate uses earlier runs of the same task and model when they exist, and otherwise a default token profile priced from OpenRouter's model list. `docs/COSTS.md` reports the measured numbers. Planning figures, at OpenRouter prices on 2026-11-28:

| Model | Input / output per 1M tokens | Planning cost per run |
|---|---|---|
| `anthropic/claude-haiku-5.5` | $0.10 / $0.50 | about $0.015 |
| `anthropic/claude-sonnet-5.5` | $2.00 / $10.00 | about $0.27 |

These assume about 120k input tokens and 3k output tokens per run (six model calls, each carrying Hermes's large system prompt), before any prompt-cache savings. The planned experiment comes to about $3.40 for the 225 Haiku runs and about $20 for the 75 Sonnet runs, about $25 with the pilot and judge calls. Running the platform itself costs nothing beyond the machine.

## 18. Assumptions

- One trusted operator runs the platform on their own machine.
- Tasks are self-contained: everything the agent needs is in the prompt, the files, the skills or memory. Runs make no changes outside their workspace.
- OpenRouter is the model provider. Prices and model availability are as of 2026-11-28.
- "Better" means a higher pass rate (or score) on this suite. Results generalise only as far as the suite represents the real work.
- Memory content belongs to the scenario, the suite. A config only decides whether the agent has memory.
- Each run is independent. Hermes's self-improvement is off, so skills and memory are evaluated as configured, not as learned.
- Hermes behaves as at the pinned commit.
- The judge model grades consistently enough for the few subjective checks. Its rationale is stored so that this can be audited.

## 19. Known limits

A summary; `docs/LIMITS.md` has the detail and the measured numbers.

- Statistical power is bounded by the number of tasks. A 15-task suite only detects large effects, and the report says so.
- Judge checks inherit the judge model's biases.
- The runner depends on Hermes internals, guarded by the contract test and the pin.
- Runs in the same container are not isolated from each other as a security matter.
- OpenRouter can route a model to different upstream providers. Configs can pin the provider order to reduce this.
- One host, one worker pool, no accounts.

## 20. Decision log

| Decision | Chosen | Rejected, and why |
|---|---|---|
| How to drive Hermes | Python library, one process per run | CLI one-shot: goes through the daemon, lossy events, no cost. API server: config applies to a whole profile. ACP: same daemon, nothing extra |
| Queue | The `runs` table with `SKIP LOCKED` leases | BullMQ: adds Redis and a second source of truth. pg-boss: a library to learn, and the runs table already holds the state the UI shows |
| Store | PostgreSQL with JSONB traces | SQLite: concurrent writers from the worker pool. MongoDB: the reports are relational aggregates |
| Live updates | SSE fed by Postgres LISTEN/NOTIFY | WebSockets: the data only flows one way. Polling: laggy, and wasteful while a run streams |
| Statistics | Task-level paired t-interval plus exact permutation test | Per-run tests: overstate confidence. Bootstrap alone: too narrow at small n. Bayesian models: harder to explain in one line |
| Task definitions | YAML in the repo, imported as immutable revisions, editable in the UI | UI only: tasks would not be reviewable like code. Files only: no in-product authoring |
| Check scripts | TypeScript run by Node's built-in type stripping | Python: keeps the stack TypeScript-first |
| Packaging | One image run as two Compose services (`api`, `worker`), plus Postgres | Separate images per service: three builds for a local tool. API and worker in one process: a long experiment would compete with the API for the event loop, and a worker crash would take the API down |
