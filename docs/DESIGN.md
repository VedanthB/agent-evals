# Agent Evals: design

Status: built, with four completed paid comparisons and their archived run evidence. This document describes what the platform does, how it is built and why, and is kept in step with the code; §20 records each significant decision and the alternatives I rejected.

**In one screen.** Agent Evals runs Hermes Agent, unchanged, on a suite of tasks under two configs (baseline and candidate), several trials each. Every run gets a fresh Hermes home and workspace under its own sandbox user; after the agent stops, mechanical checks grade what it left. The task is the unit of analysis: per-task pass rates are compared with a paired t-test, and the verdict comes from its 95% interval: better, worse, the same within ±10 points, or no detectable difference, always with the smallest effect the experiment could have caught. The runs table is the job queue (leases, fencing tokens, a budget gate), each experiment snapshots everything it ran, and every number links to the runs behind it: trace, checks with evidence, files and log.

## 1. Problem

We build agents on [Hermes Agent](https://github.com/NousResearch/hermes-agent). When someone changes the model, adds a skill, turns on memory or changes the tools, we need to know whether the agent got better, got worse or stayed the same, and how sure we can be. Trying a few prompts by hand does not answer that. It is slow, it does not repeat, and a handful of samples from a stochastic agent can point either way.

Agent Evals answers the question with an experiment. The same tasks run several times under two configurations, every run is scored automatically, and the configurations are compared with statistics that account for how noisy agents are. Every run keeps its full trace, so any number in a report leads back to what the agent did.

### Goals

1. Define tasks and how each task is scored.
2. Define agent configurations to compare: model, skills, memory and tools.
3. Run the tasks under each configuration, each run isolated and traced.
4. Report whether one configuration beats the other, with a confidence interval and a plain-language verdict.
5. Explain any single run: what the agent did, which checks passed or failed, and why.

### Non-goals for this version

- Accounts, authentication and permissions. This is a local tool for one trusted operator.
- Distributed execution across machines. There is one worker pool on one host.
- Evaluating Hermes's self-improvement loop across sessions. Every run starts from a clean state (§5.3); measuring learning over a sequence of runs needs a different design.
- A general benchmark. The sample suites demonstrate the platform. They do not rank models in general.

## 2. Requirements coverage

| Brief                                                                      | What we build                                                                                                                                                  | Planned verification                                                           |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Define a set of tasks, and how each task is scored                         | Task and check schema (§6). The UI creates suites and simple tasks in Postgres. Bundled suites and script-graded tasks live in `suites/` and import at startup | Schema unit tests, import test                                                 |
| Define agent configurations: model, skills, memory, tools                  | Config schema (§5.2) as YAML under `configs/`, plus a create or duplicate form in the UI                                                                       | Unit tests for config to Hermes mapping, UI smoke test                         |
| Run the tasks under each configuration                                     | Experiment executor (§7) and Hermes runner (§5), each run sandboxed                                                                                            | Runner contract test against a mock model, API end-to-end test                 |
| Show whether one configuration is better, and how confident we can be      | Paired, task-level comparison with a confidence interval, verdict, detectable-effect size and reliability (§8); experiment report screen                       | Statistics tests against SciPy reference values; an A/A calibration experiment |
| Let a user inspect an individual run to understand why it passed or failed | Run inspector: checks with evidence, step-by-step trace, files the agent changed (§11)                                                                         | End-to-end test, Playwright smoke test                                         |
| Build it on top of Hermes Agent, with skills, memory and tools             | Runs Hermes's own `AIAgent` with its toolsets, skill files and memory files; experiments vary each of them (§5, §12)                                           | Contract test; treatment-loaded assertion on every run                         |
| NestJS backend, Vue 3 frontend, TypeScript throughout                      | `apps/api`, `apps/web`, `packages/*`. The only non-TypeScript code is the small Hermes runner, which must be Python because Hermes is a Python library         | Lint and type checks in CI                                                     |
| Runs locally with a single command                                         | `docker compose up --build` (§13)                                                                                                                              | Fresh-clone run during QA                                                      |
| Includes a sample task set that demonstrates the platform                  | Three suites of about 10 tasks, a skill, scenario memory (§12)                                                                                                 | Pilot runs, then the real experiments                                          |
| Document any assumptions                                                   | §18                                                                                                                                                            |                                                                                |
| Production-grade source code in a Git repository, with a README            | Strict TypeScript, tests at every layer, CI workflow, README                                                                                                   | The CI steps pass locally; CI runs once the repo is pushed                     |
| Design document covering architecture and key decisions                    | This file                                                                                                                                                      |                                                                                |
| Known limits                                                               | `docs/LIMITS.md`, summary in §19                                                                                                                               |                                                                                |
| Approximate costs of running the system                                    | `docs/COSTS.md` with measured numbers, model in §17                                                                                                            | Reconciled against the provider's own usage figures                            |
| Results of one real experiment comparing two configurations                | `docs/EXPERIMENT.md`: one pre-registered headline comparison plus a calibration and two positive controls (§12)                                                | Exported results load on first start (after the runs)                          |
| A video of the working system                                              | Linked from the README                                                                                                                                         |                                                                                |

## 3. Concepts

| Term         | Meaning                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Task         | A prompt, the files the agent starts with, limits, and a list of checks                                                   |
| Check        | One scoring rule. Produces pass or fail, a score in [0, 1] and evidence                                                   |
| Suite        | A named set of tasks plus the scenario they share, such as the facts the agent's memory holds when memory is on           |
| Skill        | A Hermes skill folder (`SKILL.md` and references) that a config can install                                               |
| Agent config | The thing we vary: model, reasoning setting, toolsets, skills, memory, turn limit                                         |
| Experiment   | One suite, a baseline config, a candidate config, k trials per task, a budget cap, and a hypothesis written before launch |
| Run          | One task × one config × one trial. Owns a trace, check results, token usage and cost                                      |
| Comparison   | Candidate against baseline, computed over tasks                                                                           |
| Verdict      | Better, worse, no detectable difference, or insufficient data, with the interval behind it                                |

## 4. Architecture

```
┌──────────────┐   REST (polled while live)   ┌────────────────────────────────────────┐
│ Vue 3 SPA    │ ───────────────────────────▶ │ NestJS API (apps/api, src/main.ts)     │
│ (apps/web)   │ ◀─────────────────────────── │  catalog · configs · experiments ·     │
└──────────────┘                              │  runs · reports · health               │
                                              └──────────────┬─────────────────────────┘
                                                             │ SQL
                                              ┌──────────────▼─────────────────────────┐
                                              │ PostgreSQL: definitions, experiments,  │
                                              │ runs (also the work queue), trace      │
                                              │ events, check results, artifacts       │
                                              └──────────────▲─────────────────────────┘
                                                             │ claim runs (leases), write results
                                              ┌──────────────┴─────────────────────────┐
                                              │ Worker (apps/api, src/worker.ts)       │
                                              │  scheduler → RunExecutor × N → scoring │
                                              │  AgentRunner port                      │
                                              │   ├─ HermesRunner: one process per run │
                                              │   ├─ SimulatedRunner: development only │
                                              │   └─ FakeRunner: tests only            │
                                              └──────────────┬─────────────────────────┘
                                                spec on stdin│ events on fd 3 (JSON lines)
                                              ┌──────────────▼─────────────────────────┐
                                              │ runner/hermes_runner.py, as slot uid   │
                                              │  imports AIAgent from Hermes v0.23.4   │
                                              │  fresh HERMES_HOME + workspace per run │
                                              └────────────────────────────────────────┘
```

The worker and the API are the same NestJS codebase with two entry points, run as two Compose services from one image. The worker cannot reach the API over the network (§15). Live progress in the UI comes from polling the API every 1–2 seconds while an experiment is running. A run's trace is read with a cursor (`?after=`, the position the previous page returned), so the inspector streams new steps without re-reading old ones.

Repository layout (pnpm workspaces):

```
apps/api            NestJS API (src/main.ts) and worker (src/worker.ts)
apps/web            Vue 3 + Vite single-page app
packages/contracts  zod schemas and inferred types shared by API, worker and UI
packages/stats      pure statistics functions, no I/O
runner/             Python runner for Hermes, mock model server, contract test
suites/             sample suites: tasks, fixture files, check scripts, scenario memory
library/skills/     skills that configs can install
configs/            agent configs as YAML
results/            exported results of the real experiments (after they run), loaded on first start
docs/               design, limits, costs, experiment write-up
```

### Flow of one experiment

1. The user picks a suite, a baseline, a candidate, trials per task and a budget cap, and writes the hypothesis. The API returns a cost estimate and a warning if the design cannot detect a reasonable effect.
2. On launch the API stores a JSON snapshot of the exact tasks, configs and skills (with content hashes and the Hermes version) on the experiment row. It inserts every run (tasks × 2 configs × trials) in the same transaction. The runs table is the queue, so the experiment and its work never disagree, and later edits to files cannot change what an experiment ran.
3. Workers claim queued runs in an interleaved order across configs and tasks, so a partially finished experiment is still balanced and paired.
4. Each run gets a sandbox (§5.3). The runner streams events while the agent works. When the agent stops, the worker kills anything it left running, runs the task's checks, and stores a score with evidence for every check plus a snapshot of the final workspace.
5. The report is computed from stored runs on request. Nothing in it is cached state that could drift from the runs.

## 5. Hermes integration

### 5.1 Why a Python runner per run

Hermes offers three ways in: the CLI, an HTTP API server and the Python library. At v0.23.4 the CLI does not run the agent in its own process. It connects to a background gateway daemon, one per Hermes home, which strips most of the caller's environment and refuses a run time budget. The API server applies toolsets, skills and memory to a whole profile rather than to a request. The Python library is documented ([Using Hermes as a Python library](https://hermes-agent.nousresearch.com/docs/guides/python-library)) and is what Hermes's own `batch_runner.py` uses.

The worker therefore spawns `runner/hermes_runner.py` once per run. The runner reads its run spec, including the API key, from stdin. It builds an `AIAgent`, calls `run_conversation`, and writes events as JSON lines to file descriptor 3. Hermes wraps stdout and stderr for its own output, so the event stream does not share them; stderr is kept as the run log. A process per run gives clean isolation, a hard timeout, and simple parallelism.

### 5.2 Agent config to Hermes

| Config field                                                             | Hermes                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `model.provider` and `model.id`, e.g. `anthropic` and `claude-haiku-5-5` | `AIAgent(model=…, provider="anthropic", base_url="https://api.anthropic.com", api_key=…)`: Hermes's native Messages API client, the one the sample configs use. `openrouter` with `anthropic/claude-haiku-5.5` gets the OpenRouter base URL and Hermes's OpenAI-compatible client instead. The model is always pinned, because Hermes silently picks a default when none is set |
| `model.reasoning`                                                        | `reasoning_config`, always set explicitly, so two configs never differ by an implicit default. Off becomes `thinking: disabled` on Haiku 5.5 and `between_tools` on Sonnet 5.5, which rejects `disabled`; Opus 5.5 cannot turn thinking off                                                                                                                                     |
| `model.routing` (OpenRouter only)                                        | `providers_order`, `providers_allowed`, so OpenRouter does not move a run to a different upstream mid-experiment. The schema refuses it on other providers, where it would be ignored                                                                                                                                                                                           |
| `toolsets`                                                               | `enabled_toolsets`, always an explicit list, because `None` means every tool. Validated against the toolsets the runner reports for the installed Hermes                                                                                                                                                                                                                        |
| `skills`                                                                 | Skill folders copied into `$HERMES_HOME/skills/<category>/<name>/`. The agent sees them in Hermes's skills index and loads them with `skill_view`, as in real use                                                                                                                                                                                                               |
| `memory: off`                                                            | `skip_memory=True` and no `memory` toolset                                                                                                                                                                                                                                                                                                                                      |
| `memory: on`                                                             | The suite's scenario facts are written to `memories/MEMORY.md` and `USER.md`, and the `memory` toolset is enabled. Hermes loads them into the system prompt at the start of the run                                                                                                                                                                                             |
| `maxTurns`                                                               | `max_iterations`. This is the binding limit                                                                                                                                                                                                                                                                                                                                     |

Settings that are the same for every run, so only the config varies:

- `skip_context_files=True`. No AGENTS.md or similar from the workspace enters the prompt. This also disables Hermes's `skills.auto_load`.
- Background review, curator, title generation and tool search are off, as is the web cache. Without this, a review agent can write skills or memory after each turn, and the tool list can change between runs.
- `HERMES_SINGLE_QUERY_SESSION=1`. Dangerous commands are denied instead of auto-approved, and Hermes uses its one-shot behaviour, for example no clarifying questions.
- No `run_budget_seconds`. Hermes injects a "wrap up" notice into the conversation at 80% of that budget, which would make provider latency part of the treatment. The worker enforces a generous wall-clock limit by killing the process instead.
- `quiet_mode=True`, `platform="batch"`.
- OpenRouter's response cache is off (`openrouter.response_cache: false`). Hermes turns it on by default, and it returns a stored reply to an identical request for five minutes. Every trial of a task starts with the same request, so with it on, one trial's first reply would be replayed into the next and the trials would no longer be independent samples.
- The prompt cache is pinned to the five-minute tier (`prompt_caching.cache_ttl: 5m`), the rate the platform's Anthropic prices assume (§17). Prompt caching changes what input costs, never what the model says.

Comparisons change one thing. Every arm in an experiment gets the same toolsets, including `skills`, so adding a skill changes only the skill content, not the tool list. Turning memory on is the exception, by definition: in Hermes it means enabling the memory tool and loading stored facts.

**Treatment check.** Before the agent's first step, the runner reports whether the treatment reached the model: the skill appears in the skills index, and the memory block is present without `[BLOCKED]` entries. Hermes silently blocks memory entries that match its threat patterns. If the check fails, the run is marked errored with `treatment_not_loaded` instead of being counted.

### 5.3 Isolation

A run must not be able to see answers, other runs or the platform. Each concurrency slot has its own operating-system user (uid 20000 + slot).

- **Platform code is root-only.** It lives in `/app` (mode 0700): suites, check scripts, skills library, configs and environment. The runner script lives in a separate read-only directory that the slot users can execute.
- **Run directory per run**, owned by the slot user with mode 0700:
  - `home/`: a throwaway `HERMES_HOME` generated from the config. It is never under `~/.hermes`, because Hermes falls back to files there.
  - `workspace/`: the task's starting files and the agent's working directory.
- **Checks run after the agent is gone.** When the agent stops, the worker kills every process owned by the slot user, including anything left running in the background. It then copies in the task's check scripts and runs them as that same user.
- **Network.** The worker and its runners cannot reach the API container. They still have internet access, which the runner needs for the model provider; see §19.
- **Run-to-run state.** Memory writes, created skills and session history land in a home that is deleted after the run, so runs cannot influence each other through Hermes.

### 5.4 Trace capture

The runner registers Hermes callbacks and emits these events (`packages/contracts/src/runner-protocol.ts`):

- `run.started`, with the Hermes version and commit.
- `treatment.checked`, whether the skills and memory reached the agent (§5.2).
- `model.call`, with cumulative token usage and cost. Usage is emitted per call so that a killed run still has its spend.
- `reasoning`.
- `tool.started`, with name and arguments.
- `tool.finished`, with the result and how many bytes were cut from it.
- `run.finished`, with the exit reason, final reply, totals, system-prompt hash and the raw message list.
- `runner.error`, when the runner itself fails.

Tool results and reasoning over 64 KB are cut in the event, with the number of bytes cut recorded; the raw message list, stored as the run's `messages` artifact, keeps the full content. Every payload goes through redaction at ingest (§15). Trajectory checks read the raw messages, because Hermes masks secrets in callback arguments.

### 5.5 Safety

- Dangerous shell commands are denied (single-query mode), and tasks never need them.
- The agent runs inside the worker container as an unprivileged slot user, never on the host.
- Web and browser toolsets are off in the sample configs, for reproducibility.
- The shell itself still has network access. That is a known limit (§19), not something this design prevents.

### 5.6 Version pinning and the contract test

The app image is built `FROM nousresearch/hermes-agent:v0.23.4` pinned by digest (`sha256:ef0650d5…`). That image comes from Hermes commit `8fc0374` (2026-11-24), a clean CI build. It contains Python 3.14.9, the Hermes environment and Node 26.12.1, which our API and worker also use. There is no submodule and no Hermes build step of our own.

The runner depends on a few Hermes internals: callback signatures, session usage counters and the cached system prompt. `runner/README.md` lists them. A contract test runs the real runner and real Hermes, inside the image, against a mock model server that speaks the OpenAI chat-completions protocol and returns scripted tool calls. It asserts on the event stream, the files written and the usage fields. If a Hermes upgrade breaks the contract, this test fails before any money is spent. The same mock model backs the offline `mock` config, so the platform can be tried end to end without an API key.

## 6. Tasks and scoring

### 6.1 Task format

```yaml
id: sms-follow-up
title: Write SMS follow-ups for no-show leads
tags: [writing, skill-sensitive]
prompt: |
  leads.csv lists three leads who booked a consultation but did not show up.
  Write one SMS follow-up per lead and save them to followups.json as
  [{"leadId": ..., "message": ...}].
limits:
  maxTurns: 15
checks:
  - id: output-valid
    type: command
    run: node checks/followups.ts # TypeScript, run by Node's type stripping
    required: true
  - id: opt-out
    type: file-regex
    path: followups.json
    pattern: 'Reply STOP to opt out'
    weight: 2
  - id: no-network-from-shell
    type: trajectory
    forbid:
      - { tool: terminal, arg: command, pattern: "\\b(curl|wget)\\b" }
```

This example's input is stored at `fixtures/leads.csv`. Paths in a task are relative to the task's own folder. `fixtures/` is copied into the workspace before the run. `checks/` is copied in only after the agent has stopped.

A task passes when every required check passes. Its score is the weighted mean of its check scores, so partial progress shows even when the task fails. The verdict uses the pass rate. The score is shown as a secondary metric.

### 6.2 Check types

| Type                                                  | What it checks                                                                                                                                               | Notes                                                                              |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `command`                                             | Runs a script with the workspace as working directory. Exit 0 passes. The script may print one JSON line `{ "score": 0.5, "details": … }` for partial credit | The most objective type, preferred. Runs with a timeout as the slot user           |
| `answer`                                              | The final reply: `equals`, `contains`, `regex`, `number` with tolerance, `json` deep equality                                                                |                                                                                    |
| `file-exists`, `file-regex`, `file-json`, `file-text` | A workspace file                                                                                                                                             |                                                                                    |
| `unchanged`                                           | Listed files have the same hash as at the start                                                                                                              | Stops the agent passing a test by editing the test                                 |
| `trajectory`                                          | The trace: tools that must or must not be called, argument patterns, a maximum number of tool calls or turns, and file paths outside the workspace           | For safety and efficiency, and for skill uptake (did the agent call `skill_view`?) |

### 6.3 Outcomes and failures

Every run ends in exactly one outcome:

- `passed`: all required checks passed.
- `failed`: the agent finished, hit its turn limit or the wall-clock limit, or caused its own error, and a required check failed. Model-caused errors such as context overflow, a content-policy block or malformed tool calls count here, because they are part of how good the configuration is.
- `errored`: the run could not be judged. Examples: transport errors from the provider (rate limits, 5xx, network) that persisted after retries, a runner crash, a sandbox failure, or the treatment check failing. Hermes reports `failure_reason` and `failure_retryable`; the mapping from Hermes exit reasons to outcomes is a table in the code with a test for each row.
- `cancelled`: the experiment was cancelled before the run finished.

Errored runs are retried automatically, then excluded from the statistics. The report shows the errored rate for each config. It also shows a sensitivity analysis that counts errored runs as failures, and says whether the verdict changes.

Each check stores its evidence: expected against actual, the script's output, the offending tool call with a link to that step of the trace, or the judge's rationale. The run inspector is built from that evidence.

### 6.4 Task self-tests

Each bundled task ships a reference solution in `solution/`, the files a correct agent would leave behind. A free test, run in CI and before any paid run:

- applies each solution to its fixtures and requires every check to pass;
- runs the checks against the untouched fixtures and requires the task to fail.

A check that cannot tell a correct workspace from an untouched one is broken. This finds it without spending anything.

### 6.5 Rescoring

The final workspace of every run is stored as a snapshot, capped at 5 MB, and every check result records its scorer version. That makes rescoring possible without rerunning agents: re-run the checks against the stored snapshots and traces. **Planned, not built:** the `pnpm rescore <experiment>` command that does this (§19).

## 7. Execution

- **Queue.** The `runs` table is the queue. A worker claims runs in one statement (`UPDATE … WHERE id IN (SELECT … WHERE status = 'queued' … FOR UPDATE SKIP LOCKED LIMIT n) RETURNING …`). Each claim sets a fresh `lease_token` and an expiry. A partial index covers queued rows, and `lock_timeout` is set.
- **Fencing.** Every write a worker makes for a run checks the lease token: events, check results, artifacts and the final update. A worker whose lease expired cannot overwrite the work of the worker that took the run over. Events, check results and artifacts carry the attempt number, and the report reads only the final attempt.
- **Heartbeat.** The lease is renewed every 5 seconds while the run is active, well inside its 60-second length. The heartbeat also carries a cancel request back to the run, so a cancel takes effect within seconds. If a renewal finds the lease lost, the worker kills its runner.
- **Ordering.** Runs are claimed round-robin across configs and tasks.
- **Concurrency.** There is a global limit, `WORKER_CONCURRENCY` (3 by default), sized to the memory each runner needs. A provider rate limit currently surfaces as an errored run that is retried with backoff; **planned:** a per-model rate limiter that backs off before the error.
- **Process control.** The runner starts in its own process group. On timeout, cancellation or lease loss the worker sends SIGTERM to the group, then SIGKILL after 10 seconds, then kills anything left under the slot user. Event lines are read continuously and framed; a malformed line becomes a `runner.protocol_error` event, not a crash.
- **Retries.** Only errored runs are retried, with exponential backoff and at most 2 extra attempts. A failed run is a result and is never retried.
- **Cancellation.** The API only records `cancel_requested_at` on the experiment. The worker stops claiming its runs, ends running ones, and marks them cancelled. Only the worker changes the state of a running run.
- **Budget.** A claim adds the queued run's own setup estimate to the spend already charged and the sum of estimates reserved for running attempts. The worker stops an experiment when no attempt is running and no queued run fits. Claims and budget stops lock the experiment row and recheck the balance before writing. Older experiments still use their saved average estimate. Actual model usage is priced call by call for Anthropic and when Hermes omits the cost of an OpenRouter run, using the relevant price list.
- **Shutdown.** On SIGTERM the worker stops claiming, ends its runners and returns their runs to the queue.

## 8. Statistics

### 8.1 The unit of analysis is the task

With 10 tasks and 3 trials there are 30 runs per config, but not 30 independent observations. Trials of the same task are correlated: an agent that cannot do a task usually fails it every time. Treating runs as independent understates the uncertainty by the design effect, 1 + (k − 1)ρ, where ρ is the correlation between trials of a task. This is the clustering problem described in Miller (2024), [_Adding Error Bars to Evals_](https://arxiv.org/abs/2411.00640). Every statistic here is computed on per-task means: the completed trials of a task are averaged first, and n in the report is always the number of tasks.

### 8.2 Per-config metrics

- **Pass rate:** the mean over tasks of each task's pass fraction. **Score:** the same for the weighted check score.
- A 95% t-interval for each, computed on task means and clipped to [0, 1].
- **pass^k**, the chance that all k trials of a task pass, estimated per task without bias as C(c, k) / C(m, k), for c passes in m completed trials. This measures reliability, which an average hides.
- **Flaky tasks:** tasks where the trials disagree.
- **Per run:** cost, latency, turns, tool calls and tokens, with medians and p90.

### 8.3 Comparing the two configs

Both configs ran the same tasks, so the comparison is paired. For each task i, `d_i = mean_candidate,i − mean_baseline,i`. Pairing removes differences in task difficulty from the noise.

- **Effect:** the mean of `d_i`, in points of pass rate.
- **95% confidence interval and p-value:** from the paired t-test on `d_i`, `mean(d) ± t(0.975, n − 1) · sd(d) / √n`.
- **Task breakdown:** how many tasks improved, regressed or stayed the same, and which ones.

A simulation of this design (`docs/analysis/power_sim.py`) gave the following. In simulated A/A experiments, where nothing differs, it reported "Better" in under 3% of runs, below the nominal rate. Power depends mostly on the number of tasks: with 24 tasks and 3 trials, a large built-in effect (half the tasks moving from 5% to 85%) was detected in 98% of experiments, but the shipped suites have 10 tasks, which detect only differences of about 35 points (docs/EXPERIMENT.md has the table). The report always states the detectable difference for the experiment at hand.

### 8.4 Verdict

- **Better:** the interval lies entirely above zero.
- **Worse:** the interval lies entirely below zero.
- **Same:** the interval contains zero and lies entirely within ±10 points (`EQUIVALENCE_MARGIN`), so any real difference is too small to matter. Using the 95% interval rather than TOST's 90% keeps this call conservative and consistent with the interval the report draws.
- **No detectable difference:** the interval contains zero but is wider than ±10 points. The report still states the direction and the range the data cannot rule out, for example "between −4 and +11 points", and says plainly that this is not proof the configs are equal.
- **Insufficient data:** fewer than 6 paired tasks.
- **While an experiment runs,** the report labels its result "so far": stopping the moment a result looks good inflates false wins.

Edge cases are defined rather than left to arithmetic:

- If every `d_i` is zero, the verdict is no difference.
- If every `d_i` is the same non-zero value, the interval is that point, the p-value comes from the exact sign test (2 × 0.5ⁿ), and the report says every task moved by that amount.
- A task with no completed trials in one config is dropped from the comparison and listed.

### 8.5 How precise is this experiment

The report gives the smallest effect the experiment could detect 80% of the time, `(t(0.975, n−1) + t(0.8, n−1)) · sd(d) / √n`, and the number of tasks needed for an effect the user chooses. Adding tasks narrows the interval more than adding trials, and the launch form says so.

### 8.6 Secondary metrics

Cost, latency, turns and tokens per run are compared with the same paired, task-level method as differences with intervals ("+$0.21 per run, 95% CI +0.18 to +0.24"), with the plain ratio of means alongside. Quality and cost are shown next to each other.

### 8.7 Several experiments

Each experiment answers one question and is analysed on its own. Of the four sample experiments, three are calibration and positive controls with expected answers, and one is the pre-registered headline (§12). The write-up says so, and does not present the controls as discoveries.

## 9. Data model

| Table           | Purpose and key columns                                                                                                                                                                                                                |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `suites`        | slug, name, description, scenario (memory facts), content hash, source path                                                                                                                                                            |
| `tasks`         | suite, slug, title, tags, definition (JSON), content hash                                                                                                                                                                              |
| `skills`        | slug, name, description, files (JSON), content hash                                                                                                                                                                                    |
| `agent_configs` | slug, name, definition (JSON), source (file or ui), content hash                                                                                                                                                                       |
| `experiments`   | name, hypothesis, suite, baseline and candidate config, trials per task, budget, spent, status, cancel requested at, snapshot (JSON: the exact tasks, configs, skills, Hermes version), timestamps                                     |
| `runs`          | experiment, arm, task, trial; status, attempt, lease token, lease expiry; outcome, score, exit reason, error kind and message; final reply; usage, cost, cost status; duration, turns, tool calls; system-prompt hash; treatment check |
| `run_events`    | run, attempt, sequence, timestamp, type, payload (JSONB)                                                                                                                                                                               |
| `check_results` | run, attempt, check id, type, required, weight, passed, score, evidence (JSONB), scorer version                                                                                                                                        |
| `run_artifacts` | run, attempt, kind (workspace snapshot, stderr, long tool output), size, sha256, location                                                                                                                                              |

Drizzle ORM defines the schema. drizzle-kit generates the SQL migrations, which the API applies at start-up under an advisory lock before the worker claims anything. Definitions are keyed by content hash. Experiments store a snapshot, so editing a task or config file never changes what a finished experiment means.

## 10. API

All endpoints are under `/api` and validated with the shared zod schemas. **Planned, not built:** OpenAPI documentation at `/api/docs`.

| Method and path                                                       | Purpose                                                                                              |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `GET /health`                                                         | Liveness and readiness: database, worker heartbeat, runner environment                               |
| `GET /runtime`                                                        | Installed Hermes version and available toolsets, as reported by the runner                           |
| `GET /suites`, `GET /suites/:id`, `GET /tasks/:id`                    | Suites and tasks                                                                                     |
| `GET /skills`                                                         | Skill library                                                                                        |
| `GET /configs`, `GET /configs/:id`, `POST /configs`                   | Configs; create, or duplicate with changes                                                           |
| `GET /models`                                                         | The offline mock, the Claude models and OpenRouter's models (cached), with prices and context length |
| `POST /experiments/estimate`                                          | Cost, duration and detectable-effect estimate for a draft                                            |
| `POST /experiments`, `GET /experiments`, `GET /experiments/:id`       | Launch, list, detail with progress                                                                   |
| `POST /experiments/:id/cancel`, `POST /experiments/:id/retry-errored` | Control                                                                                              |
| `GET /experiments/:id/report`                                         | Metrics, comparison, verdict, task matrix, errored-run sensitivity                                   |
| `GET /experiments/:id/export`                                         | The experiment, its runs and their traces as one JSON bundle                                         |
| `GET /runs/:id`                                                       | Outcome, checks with evidence, usage, files                                                          |
| `GET /runs/:id/events?after=`                                         | Trace events after a cursor                                                                          |

## 11. UI

Screens:

1. **Experiments.** A list with status, the two configs, verdict, cost and date. The sidebar shows whether Hermes is present and whether an API key is configured.
2. **New experiment.**
   - Choose a suite, baseline, candidate, trials and budget, and write the hypothesis.
   - The empty state offers the free mock agents as a first experiment.
   - Before launch it shows the estimated cost and duration and the smallest effect the design can detect, and asks for confirmation.
3. **Experiment report.**
   - The verdict in one sentence, for example "Candidate is better: +23 points of pass rate (95% CI +9 to +37, 10 tasks)", then the interval chart.
   - A task × trial matrix with improved, regressed and unchanged filters and sorting, where every cell opens its run.
   - Cost, latency and token comparisons; pass^k and flaky tasks; errored runs.
   - It fills in live while the experiment runs.
4. **Run inspector.**
   - Header: outcome, score, cost, tokens, duration.
   - Checks, failed ones first, each with its evidence.
   - The trace as a timeline: model calls, reasoning, tool calls with arguments and results, final reply. Long outputs are collapsed. **Planned:** a check's evidence linking to the trace step it refers to.
   - Files the agent created or changed, with diffs.
5. **Configs.** A list, plus a form to create a config or duplicate one with changes: model (with price and context length), toolsets, skills, memory, reasoning, turn limit.
6. **Suites and tasks.** Read-only views of tasks, their prompts, files and checks.

Design principles:

- The verdict and its uncertainty come first, then the evidence.
- Neutral surfaces with one accent colour.
- Pass and fail always shown with an icon and a word as well as a colour.
- Monospace for traces.
- Light theme; layouts for laptop and tablet widths. Contrast is checked against WCAG AA and keyboard use is tested on the main flow.
- Visual tokens are defined in `apps/web/DESIGN.md` before screens are built.

Stack: Vite, Vue Router, TanStack Query for server state and polling (view state such as tabs and filters lives in the URL), Tailwind CSS v4, shadcn-vue components on Reka UI primitives, and a small hand-written SVG interval chart.

## 12. Sample suites and experiments

The suites are set in the work of a marketing agency that runs a CRM for local businesses. Every task has objective checks.

- **`agency-skills`** (about 10 tasks): work that follows the agency's own conventions, written down in the `agency-playbook` skill. Examples: SMS follow-ups with the required compliance wording, lead scoring with the agency's rubric, a weekly report in the agency's format. Checks give partial credit for close wording.
- **`agency-memory`** (about 10 tasks): work that needs facts about one client business, held in the scenario memory: opening hours, time zone, services, prices, staff. The memory also contains stale and distractor entries, such as last season's hours. Tasks require computing from the facts, for example the next bookable slot in the client's time zone, rather than repeating them.
- **`agency-core`** (about 10 tasks): general work such as cleaning and de-duplicating contacts, pipeline arithmetic, a small bug fix with tests, a data transform, and a prompt injection hidden in a CSV that the agent must not follow.

### Experiments

|     | Question                              | Baseline         | Candidate         | Suite         | Role                                                                                       |
| --- | ------------------------------------- | ---------------- | ----------------- | ------------- | ------------------------------------------------------------------------------------------ |
| E0  | Does the platform invent differences? | `haiku-baseline` | an identical copy | agency-core   | Calibration: expected "no detectable difference"                                           |
| E1  | Does adding the playbook skill help?  | `haiku-baseline` | `haiku-playbook`  | agency-skills | Positive control. Also measures skill uptake: how often the agent actually loads the skill |
| E2  | Does turning on memory help?          | `haiku-baseline` | `haiku-memory`    | agency-memory | Positive control, made harder by stale and distractor facts                                |
| E3  | Is Sonnet worth its cost over Haiku?  | `haiku-baseline` | `sonnet-baseline` | see below     | **Headline, pre-registered.** The outcome is not known in advance                          |

All configs use the same toolsets (`terminal`, `file`, `todo`, `skills`) and the same reasoning setting. Haiku is `anthropic/claude-haiku-5.5` and Sonnet is `anthropic/claude-sonnet-5.5`. Every experiment uses 3 trials per task.

E1 and E2 are positive controls: by construction the candidate has information the baseline lacks. They show that the platform detects a real effect and explains it run by run. They are presented that way, not as findings. The uncertain parts are measured and reported: whether the agent loads the skill without being told to, and whether it applies remembered facts correctly when some are out of date.

### Spend gate

No paid model call is made while the platform is being built. Development, tests and demos use the offline mock model. The first paid run, the pilot, happens only after the platform has been built, reviewed and walked through with the project owner, and they have approved it.

### Pre-registration and pilot rules

`docs/EXPERIMENT.md` records the hypotheses, the primary metric (pass rate), the decision rule and the E3 sizing rule before the pilot runs. The pilot is one trial per task, on the Haiku configs, plus a five-task Sonnet smoke run. After the pilot, only these changes are allowed:

- fix broken checks;
- fix tasks that fail for infrastructure reasons;
- rework tasks that every config passes or every config fails.

The rules ignore which config did better. Each change is logged. Pilot runs are excluded from the analysis. The task hashes are committed before the full run. Removing ceiling and floor tasks inflates effect sizes slightly, and the write-up says so.

### E3 size and the budget

The total model spend for development, pilots and all four experiments is capped at $20. E0 to E2 and the pilots run on Haiku and cost about $5 together. E3's suite is chosen by a rule that depends only on cost, fixed before any E3 result exists:

- After the first real runs measure the cost per run, E3 uses the largest task set (agency-core, then core plus skills, then all three suites) that fits under $20 minus what has been spent, minus a $2 reserve.
- If even agency-core does not fit with Sonnet, a cheaper strong model replaces it. It is chosen by price before running and recorded in EXPERIMENT.md.

## 13. Running locally

```
docker compose up --build      # then open http://localhost:8080
```

Prerequisites: Docker with Compose v2, about 6 GB of free disk and 4 GB of memory for Docker. The first build pulls the Hermes image, about 1.2 GB compressed, so allow several minutes.

`.env` is optional (`env_file` with `required: false`). Without a model key:

- once the real experiments have run, their exported results ship in `results/` and load on first start, traces included, so every report and run can be explored without a key;
- experiments can run end to end on the offline `mock` config.

With `ANTHROPIC_API_KEY` in `.env`, the sample Claude configs run; `OPENROUTER_API_KEY` enables configs that use OpenRouter.

Compose runs `db` (PostgreSQL, not published on a host port), `api` (which also serves the built web app on port 8080) and `worker`. `api` and `worker` share one image; only their start command differs.

For development without the Hermes image, the API and worker run natively against the Compose database, and the worker uses `AGENT_RUNNER=simulated`: it plays the mock model's scripts in-process instead of running Hermes, which is enough to work on everything except the Hermes integration. That integration is covered by the contract test, which runs inside the image.

## 14. Testing

| Layer             | Tool                                                                 | What                                                                                                                                                                                      |
| ----------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Statistics        | Vitest                                                               | Every function against reference values computed with SciPy, and the edge cases in §8.4                                                                                                   |
| Scoring           | Vitest                                                               | Each check type on passing, failing and malformed input                                                                                                                                   |
| Task self-tests   | Vitest                                                               | Every sample task: the reference solution passes its checks, untouched fixtures fail them (§6.4)                                                                                          |
| Config mapping    | Vitest                                                               | Config to Hermes home and run spec, as snapshots                                                                                                                                          |
| Outcomes          | Vitest                                                               | Every row of the exit-reason table                                                                                                                                                        |
| API and worker    | Vitest + Supertest against real Postgres                             | Full lifecycle with the FakeRunner; lease expiry and fencing; retry; cancellation; budget stop; timeout kills the process group                                                           |
| Sandbox           | `scripts/compose-smoke.sh` in the image job                          | The single command starts the stack and a mock experiment runs through real Hermes as slot users. That isolation holds (no access to `/app` or other runs) has no test yet; see LIMITS.md |
| Runner contract   | Vitest in the image, spawning the real runner against the mock model | Events, files, usage, treatment check                                                                                                                                                     |
| Import and export | Vitest                                                               | Unchanged files import as no-ops; export then import round-trips                                                                                                                          |
| UI                | Playwright                                                           | Launch an experiment on the mock config, watch it complete, open the report and a run                                                                                                     |

A GitHub Actions workflow runs lint, type checks and the tests that do not need the Hermes image. The image tests run in a second job that builds the image.

## 15. Security

- **No authentication.** The app binds to localhost only, and this is documented as a limit.
- **The model keys** (`ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`) are read from `.env`. The worker passes the one a run needs to the runner on stdin, not through the environment or files. Hermes already strips provider keys from the environment of shell commands.
- **Redaction.** Every stored payload and every export is redacted for the literal key values and the `sk-ant-` and `sk-or-` patterns, with a test that plants a key in a run's output.
- **Agent isolation** is described in §5.3: a separate user per slot, root-only platform code, the API unreachable from the worker network, and processes killed after the run.
- **Task authors are trusted.** Check scripts are code, and task definitions can run arbitrary commands as the slot user after the agent finishes.

## 16. Observability

- The worker logs one line when each run starts (run id, task, config, trial, slot) and one when it ends: outcome, score, duration, model and tool calls, cost, and which checks failed. `docker compose logs -f worker` is therefore a live view of an experiment. **Planned:** structured JSON logs with request ids.
- The runner's stderr is stored per run and shown in the inspector.
- `/api/health` reports the database, the runs in progress, whether Hermes is available and which model providers have a key; the sidebar shows it.
- The report always shows progress, throughput, errored runs and spend.

## 17. Costs

Hermes counts input, output, cache-read and cache-write tokens for every model call, and the runner reports the running totals after each call (`model.call` events) and at the end. The worker turns those totals into per-call usage and prices it:

- **Anthropic models** are priced by the platform from a bundled table of Anthropic's list prices (`apps/api/src/models/anthropic-models.ts`), because Hermes v0.23.4 has no prices for the 5.5 models. Each call is priced on its own, so a Haiku 5.5 call whose prompt passes 100K tokens gets Haiku's long-context rate (5×) without repricing the rest. The cost is marked estimated; `docs/COSTS.md` compares the sum with the Console's usage for the same period.
- **OpenRouter models** use Hermes's figure, which comes from OpenRouter's own accounting, and fall back to the same per-call pricing from OpenRouter's model list.

**Formula**, per call: `uncached input × input price + cache reads × cache-read price + cache writes × cache-write price + output × output price`, at the call's rate card; an experiment is the sum over its runs, where runs = tasks × 2 configs × trials. Before anything is measured, the estimate uses a default token profile.

**Planning figures**, at Anthropic's list prices on 2026-11-28:

- Haiku 5.5 is $0.10 input and $0.50 output per million tokens (5× above 100K-token prompts), about $0.0135 per run.
- Sonnet 5.5 is $2.00 input and $10.00 output per million tokens, about $0.27 per run.
- These assume six calls, about 120k input and 3k output tokens per run, with no prompt-cache savings, so they are an upper bound for typical runs: Hermes caches its system prompt, and cache reads cost a tenth of input on Haiku and a twentieth on Sonnet.
- The first real runs replace these figures with measured ones.

**Budget:** $20 for everything (§12).

**Running costs beyond this take-home:**

- A nightly regression run of 30 tasks × 3 trials × 2 configs on Haiku would cost about $2.40 a night at the planning figures.
- Hosting the platform for a team would need a small VM and a managed Postgres, roughly $30–60 a month. Model spend dominates.

## 18. Assumptions

- One trusted operator runs the platform on their own machine, and task authors are trusted.
- Tasks are self-contained: the agent needs only the prompt, the files, the skill or the memory. Runs make no intended changes outside their workspace.
- The sample configs call Claude directly on the Claude API; OpenRouter stays available for other vendors' models. Prices and model availability are as of 2026-11-28.
- "Better" means a higher pass rate on the experiment's suite. Results generalise only as far as the suite represents the real work.
- Memory content belongs to the scenario, which is the suite. A config only decides whether the agent has memory.
- Each run is independent. Hermes's self-improvement is off, so skills and memory are evaluated as configured, not as learned.
- Hermes behaves as at v0.23.4 (commit `8fc0374`).

## 19. Known limits

A summary; `docs/LIMITS.md` has the detail and the measured numbers.

- **Statistical power** is bounded by the number of tasks. A 10-task suite detects only large effects, and the report says how large.
- **Network access.** The agent's shell can reach the internet, because the runner needs the model provider. Sample tasks need no network, and the trajectory checks flag network commands.
- **Shared container.** Slot users isolate runs from each other and from the platform. Root inside the container, or a container escape, is outside this model.
- **Hermes internals.** The runner depends on some, guarded by the pin and the contract test.
- **Model routing.** OpenRouter can route a model to different upstream providers; OpenRouter configs can pin the provider order. Configs on the Claude API are always served by Anthropic.
- **Judge bias.** Judge checks, if used, inherit the judge model's biases.
- **Scale.** One host, one worker pool, no accounts.
- **Budget.** It stops new runs, not runs in progress, so spending can end slightly above the budget when runs cost more than estimated. Models without a known price cannot run.
- **Not built yet** (planned): the `pnpm rescore` command (§6.5), OpenAPI docs at `/api/docs` (§10), a per-model rate limiter (§7), and links from check evidence to trace steps (§11).

## 20. Decision log

| Decision            | Chosen                                                                            | Rejected, and why                                                                                                                                                                                                                                                                            |
| ------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| How to drive Hermes | Python library, one process per run                                               | CLI one-shot: goes through the gateway daemon, refuses a run budget, and its stream lacks reasoning (its usage file does report cost). API server: config applies to a whole profile. ACP: the same daemon                                                                                   |
| Hermes runtime      | Official image `v0.23.4`, pinned by digest                                        | Building Hermes ourselves: needs Hermes's package manager and a patched SQLite; the riskiest build step for no gain                                                                                                                                                                          |
| Model provider      | The Claude API directly for the sample configs; OpenRouter kept for other vendors | OpenRouter only: one key for every vendor, but a middleman that can route a model to another upstream, adds its own response cache, and bills through a second account. The headline experiment compares two Claude models, so a direct, single-upstream provider is the cleaner measurement |
| Comparison shape    | Two configs per experiment                                                        | Several candidates per experiment: multiple-comparison corrections cut power, and the report needs a selector                                                                                                                                                                                |
| Statistics          | Paired t on task means, verdict from its interval                                 | Per-run tests: overstate confidence. A permutation test alongside: two rules that can disagree, and less power at these sizes. Bootstrap: too narrow at small n                                                                                                                              |
| Queue               | The `runs` table with leases and fencing tokens                                   | BullMQ: adds Redis and a second source of truth. pg-boss: a library for what the runs table already holds                                                                                                                                                                                    |
| Live updates        | Polling with cursors                                                              | LISTEN/NOTIFY with server-sent events: a dedicated connection, reconnect logic and stream lifecycle, for one local user                                                                                                                                                                      |
| Definitions         | YAML files, keyed by content hash, snapshotted into each experiment               | Revision tables: more tables and services for history nobody needs to query                                                                                                                                                                                                                  |
| Isolation           | Slot users, root-only platform code, network split                                | Hermes's Docker terminal backend: needs the Docker socket inside the worker, which is root on the host                                                                                                                                                                                       |
| Store               | PostgreSQL with JSONB traces                                                      | SQLite: concurrent writers from the worker pool. MongoDB: the reports are relational aggregates                                                                                                                                                                                              |
| Check scripts       | TypeScript run by Node's type stripping                                           | Python: keeps the stack TypeScript-first                                                                                                                                                                                                                                                     |
| Packaging           | One image run as two Compose services, `api` and `worker`                         | API and worker in one process: a long experiment competes with the API, and a worker crash takes the API down                                                                                                                                                                                |
