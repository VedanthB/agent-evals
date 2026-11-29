# Agent Evals for Hermes Agent

Change the model, add a skill or turn on memory, and find out with evidence whether your
[Hermes Agent](https://github.com/NousResearch/hermes-agent) got better, worse or stayed the
same, and how sure you can be.

You pick a suite of tasks and two agent configs. The platform runs Hermes, unchanged, on every
task under both configs. It grades each run with mechanical checks and compares the two configs
task by task. You get a verdict with a 95% interval, and every number links back to the runs
behind it.

![The paid E2 report shows the pass-rate gain with a 95% interval, each setup’s cost per run, and one matched trial](docs/images/report.jpg)

| Every run of every task, per config                                                                     | Why one run failed                                                                                          |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| ![E2's task matrix: memory fixed seven tasks; two pass only one trial in three](docs/images/matrix.jpg) | ![A failed E2 run: the required booking check found that the agent missed K14 and K15](docs/images/run.jpg) |

> **The real experiment** ([results](docs/EXPERIMENT.md#results)). Haiku 5.5 and Sonnet 5.5
> both passed every trial on the CRM and scheduling suite. Sonnet cost 16.3 times as much per
> run, making Haiku the practical choice for the observed work. The preregistered statistical
> cost decision is inconclusive because both setups reached the ceiling. The playbook and
> memory controls improved Haiku's pass rate, with evidence available for every run. The four
> registered experiments ship in `results/` and load on first start. Their 240 runs used
> about $1.35 in model tokens.

## Run it

```bash
docker compose up --build      # then open http://localhost:8080
```

- **No key needed to review the app.** The workspace includes four task suites from
  the repository. Startup imports four saved experiments (E0–E3) into PostgreSQL.
  These are past runs with their original checks, traces, and output files. Opening a
  report makes no model calls.
- **Real models** need `ANTHROPIC_API_KEY` in `.env` (copy `.env.example`): the sample
  configs call Claude Haiku 5.5 and Sonnet 5.5 directly on the Claude API. Configs with
  `provider: openrouter` reach other vendors' models with `OPENROUTER_API_KEY`. A paid
  experiment shows its estimated cost and asks for a budget before it starts.
- **Prerequisites:** Docker with Compose v2, about 6 GB of free disk and 4 GB of memory for
  Docker. The first build pulls the pinned Hermes image (about 1.2 GB compressed), so allow
  several minutes.

With a fresh database and `IMPORT_BUNDLED_RESULTS=false`, the task catalog and planning
form still work, and the Overview and Experiments pages show their empty states.
The 40-task CRM operations benchmark is available to plan. The bundled experiments use
the earlier suites.

### A ten-minute tour

1. **Overview** (`/`) opens with the E2 memory experiment and charts the four registered
   experiments.
2. **Tasks** lets you browse suites or search all tasks. Open **CRM data & scheduling**, then
   _Normalise phone numbers to E.164_, and use **Inputs** to inspect the fictional CSV.
   **Grading** explains what must pass. Use the suite or task’s **Experiments** tab
   to see which comparisons actually ran it. **Add task** lets you select or create a suite.
3. **Agents** shows the four setups used in paid runs. Open one to see its settings and
   reports, or duplicate it to draft another comparison.
4. **Plan experiment** starts with an editable example or a blank form. Write your
   hypothesis, choose two setups and the tasks, set trials and a budget, then select
   **Review run plan**. **Start experiment** in the confirmation queues the work and
   adds it to the **Experiments** list.
5. **Experiment report** shows what changed, each setup’s pass rate and cost, and the
   estimate of uncertainty. Setup shows the frozen versions.
6. **Run inspector** opens from any square in an experiment’s Tasks tab. Follow the checks,
   trace, conversation and files, and use the paired-run link to compare the same trial
   under the other setup.

## How it works

| Step              | What happens                                                                                                                                                                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Tasks**      | A task has a prompt, starting files and grading rules. The app can save a text or CSV task with an exact reply or file check. The repo includes 70 workspace tasks and four pilot tasks, all versioned with reference solutions and self-tests.                        |
| **2. Configs**    | A config is what you vary: model, skills, memory, toolsets and turn limit. Create a setup in the UI or start from an existing setup. The included recipes are versioned YAML files.                                                                                    |
| **3. Experiment** | One suite, a baseline and a candidate config, and N trials per task. Each run is a fresh Hermes process with its own Hermes home and workspace, under its own sandbox user.                                                                                            |
| **4. Grading**    | After the agent stops, checks run against what it left: files, its final reply and its tool calls. Checks are scripts and rules, never a model's opinion. A run passes when every required check passes.                                                               |
| **5. Verdict**    | The task is the unit of analysis. A paired comparison of per-task pass rates gives "better", "worse", "the same" (the interval sits within ±10 points) or "no detectable difference", with a 95% interval and the smallest effect this experiment could have detected. |
| **6. Evidence**   | Every verdict links to its runs. Every run shows its checks with evidence, the full trace (reasoning, tool calls and results), the files it changed, and the log.                                                                                                      |

The brief's three example changes are the sample experiments:

| Question                              | Baseline         | Candidate         | Suite         |
| ------------------------------------- | ---------------- | ----------------- | ------------- |
| Does the platform invent differences? | `haiku-baseline` | an identical copy | agency-core   |
| Does adding a skill help?             | `haiku-baseline` | `haiku-playbook`  | agency-skills |
| Does turning on memory help?          | `haiku-baseline` | `haiku-memory`    | agency-memory |
| Is a bigger model worth its cost?     | `haiku-baseline` | `sonnet-baseline` | agency-core   |

The suites are set in a marketing agency that runs a CRM for local businesses: cleaning
contact exports, pipeline and commission arithmetic, booking against a client's hours, messages
in the agency's voice, and a prompt injection hidden in a lead export.

## What was asked, and where it is

| The brief asks for                        | Where                                                                                                               |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Define tasks and how they are scored      | `suites/` (format in [suites/README.md](suites/README.md)); the Tasks page                                          |
| Define agent configs                      | `configs/`; the **Agents** page for creating and inspecting setups                                                  |
| Run them                                  | **Plan experiment**, the worker and [runner/hermes_runner.py](runner/hermes_runner.py)                              |
| Say which is better, with what confidence | The experiment report: verdict, interval, per-task matrix, cost and latency                                         |
| Inspect a run                             | The run inspector: checks with evidence, trace, files and log                                                       |
| A single local command                    | `docker compose up --build`                                                                                         |
| Sample tasks and documented assumptions   | The original 30 tasks and 44 CRM follow-up tasks in `suites/`. See [assumptions](docs/DESIGN.md#18-assumptions).    |
| Design doc, known limits, costs           | [docs/DESIGN.md](docs/DESIGN.md), [docs/LIMITS.md](docs/LIMITS.md), [docs/COSTS.md](docs/COSTS.md)                  |
| Real experiment results                   | The four paid reports and saved traces in [results/](results/) and [docs/EXPERIMENT.md](docs/EXPERIMENT.md#results) |
| Video of the working system | Shared separately. |

## Architecture

[Engineering architecture and diagram](docs/ARCHITECTURE.md)

```
browser ── Vue 3 app ──▶ NestJS API ──▶ PostgreSQL ◀── NestJS worker ──▶ hermes_runner.py ──▶ Hermes Agent ──▶ Claude API
                         (serves the                   (claims runs,     (one process per     v0.23.4,        (or OpenRouter,
                          built app)                    grades them)      run, sandbox user)  pinned image    or the mock)
```

- **The runs table is the queue.** Workers claim runs with `SKIP LOCKED`, hold a lease they
  renew every 5 seconds, and fence every write with a lease token. The budget gate reserves
  the estimate for each setup. In-flight runs can finish above their forecasts.
- **Experiments are reproducible.** Creating one snapshots the suite, tasks, configs, skills and
  Hermes version. Later edits to the catalog never change what an experiment ran or how its
  runs are shown.
- **Hermes runs as a library**, one Python process per run. The agent's events stream back
  over a pipe: model calls with token usage, tool calls, reasoning and the final result.

| Path                                  | What                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------- |
| `apps/api`                            | NestJS API and worker (two entry points, one codebase), Drizzle schema and migrations |
| `apps/web`                            | Vue 3, Vite, TanStack Query, shadcn-vue and Tailwind v4                               |
| `packages/contracts`                  | Zod schemas and types shared by the API, the worker, the web app and the runner       |
| `packages/stats`                      | Paired t-test, intervals, detectable effect, pass^k; tested against SciPy values      |
| `runner`                              | The Python bridge to Hermes                                                           |
| `suites`, `configs`, `library/skills` | Sample tasks, agent configs and the agency-playbook skill                             |

## Develop

```bash
pnpm install
docker compose -f compose.yaml -f compose.dev.yaml up -d db   # Postgres on localhost:5433
pnpm build:packages
pnpm test                                                     # unit tests
pnpm --filter @agent-evals/api test:e2e                       # API and worker against real Postgres
pnpm --filter @agent-evals/api test:suites                    # every task's self-test
```

With the Compose app running, you can run the browser regression checks without model keys.
They launch an offline comparison and check its report and task snapshot. The active real
experiment check uses a fixture and does not launch a provider run.

```bash
pnpm --filter @agent-evals/web exec playwright install --only-shell chromium
pnpm --filter @agent-evals/web test:e2e
```

For UI work without the Hermes image, run the API and worker natively, the worker with
`AGENT_RUNNER=simulated`, and `pnpm --filter @agent-evals/web dev`. The simulated runner plays
the mock model's scripts without Hermes.

## Development disclosure

I used Claude Code for most of the implementation and Codex for the final audit.
I verified the behaviour in the running app and in tests.

## Docs

- [docs/DESIGN.md](docs/DESIGN.md): the design, with the decisions and what was rejected
- [docs/EXPERIMENT.md](docs/EXPERIMENT.md): the pre-registered experiments and results
- [docs/CRM-FOLLOWUP.md](docs/CRM-FOLLOWUP.md): the registered CRM follow-up protocol
- [docs/COSTS.md](docs/COSTS.md) and [docs/LIMITS.md](docs/LIMITS.md)
- [suites/README.md](suites/README.md): how to write a task
- [apps/web/DESIGN.md](apps/web/DESIGN.md): the interface's design system
