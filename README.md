# Agent Evals for Hermes Agent

Change the model, add a skill or turn on memory, and find out with evidence whether your
[Hermes Agent](https://github.com/NousResearch/hermes-agent) got better, worse or stayed the
same, and how sure you can be.

You pick a suite of tasks and two agent configs. The platform runs Hermes, unchanged, on every
task under both configs. It grades each run with mechanical checks and compares the two configs
task by task. You get a verdict with a 95% interval, and every number links back to the runs
behind it.

![The report of E2, a real experiment: memory took Claude Haiku 5.5 from 0% to 57% of tasks passed, with the 95% interval drawn against the band of differences the experiment could miss](docs/images/report.jpg)

| Every run of every task, per config                                                                     | Why one run failed                                                                                                      |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| ![E2's task matrix: memory fixed seven tasks; two pass only one trial in three](docs/images/matrix.jpg) | ![A failed run: the fees were right, but every row was keyed by line number instead of booking ID](docs/images/run.jpg) |

> **The real experiment** ([docs/EXPERIMENT.md](docs/EXPERIMENT.md#results), pre-registered):
> on the agency-core suite, Claude Sonnet 5.5 passed no more tasks than Claude Haiku 5.5 (both
> 100%) at 17 times the cost per run, so by the pre-registered rule it is **not worth it** for
> this work. The controls show the platform detects real effects: the agency playbook skill
> took Haiku from 0% to 100%, and memory from 0% to 57%, with every failure explained run by
> run. 302 paid runs cost $1.54 in all. The four experiments ship in `results/` and load on
> first start.

## Run it

```bash
docker compose up --build      # then open http://localhost:8080
```

- **No key needed to try it.** The two mock configs drive real Hermes against a scripted
  offline model, so an experiment runs end to end for free.
- **Real models** need `ANTHROPIC_API_KEY` in `.env` (copy `.env.example`): the sample
  configs call Claude Haiku 5.5 and Sonnet 5.5 directly on the Claude API. Configs with
  `provider: openrouter` reach other vendors' models with `OPENROUTER_API_KEY`. A paid
  experiment shows its estimated cost and asks for a budget before it starts.
- **Prerequisites:** Docker with Compose v2, about 6 GB of free disk and 4 GB of memory for
  Docker. The first build pulls the pinned Hermes image (about 1.2 GB compressed), so allow
  several minutes.

### A ten-minute tour

1. **Overview** (`/`): the five steps of the product, then every experiment's result on one
   scale. Start the free comparison from "Next steps": two scripted mock agents, one careful and
   one sloppy, on the ten agency-core tasks. Sixty runs take about a minute.
2. **Tasks**: "What a task is" takes one real task apart: instructions, starting files, checks,
   and how checks become a pass.
3. **The report** fills in live. The verdict leads: better, worse, the same within ±10 points,
   or no detectable difference, with its interval and the smallest difference the experiment
   could have caught.
4. **Tasks tab**: each square is one run. Open a red one: the failed check and its evidence come
   first, then the agent's full trace, the files it changed and the log. "Same trial on
   candidate" opens the run it is paired with.
5. **Configs**: duplicate one and change a single setting, such as adding the playbook skill;
   the side panel shows exactly what differs.

## How it works

| Step              | What happens                                                                                                                                                                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Tasks**      | A task is a folder: a prompt, starting files, check scripts and a reference solution. A self-test proves the solution passes and the untouched files fail. There are 30 sample tasks in three suites.                                                                  |
| **2. Configs**    | A config is what you vary: model, skills, memory, toolsets and turn limit. Configs are YAML files, or you create them in the UI by duplicating one and changing a setting.                                                                                             |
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

| The brief asks for                        | Where                                                                                              |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Define tasks and how they are scored      | `suites/` (format in [suites/README.md](suites/README.md)); the Tasks page                         |
| Define agent configs                      | `configs/`; the Configs page and its duplicate-and-edit form                                       |
| Run them                                  | The New experiment form, the worker and [runner/hermes_runner.py](runner/hermes_runner.py)         |
| Say which is better, with what confidence | The experiment report: verdict, interval, per-task matrix, cost and latency                        |
| Inspect a run                             | The run inspector: checks with evidence, trace, files and log                                      |
| A single local command                    | `docker compose up --build`                                                                        |
| Sample tasks and documented assumptions   | 30 tasks in `suites/`; assumptions in [docs/DESIGN.md §18](docs/DESIGN.md#18-assumptions)          |
| Design doc, known limits, costs           | [docs/DESIGN.md](docs/DESIGN.md), [docs/LIMITS.md](docs/LIMITS.md), [docs/COSTS.md](docs/COSTS.md) |
| One real experiment                       | [docs/EXPERIMENT.md](docs/EXPERIMENT.md): pre-registered before any paid run; results next         |

## Architecture

```
browser ── Vue 3 app ──▶ NestJS API ──▶ PostgreSQL ◀── NestJS worker ──▶ hermes_runner.py ──▶ Hermes Agent ──▶ Claude API
                         (serves the                   (claims runs,     (one process per     v0.23.4,        (or OpenRouter,
                          built app)                    grades them)      run, sandbox user)  pinned image    or the mock)
```

- **The runs table is the queue.** Workers claim runs with `SKIP LOCKED`, hold a lease they
  renew every 5 seconds, and fence every write with a lease token. A crashed worker's runs go
  back to the queue, and the budget gate stops new runs before spending passes the budget.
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

For UI work without the Hermes image, run the API and worker natively, the worker with
`AGENT_RUNNER=simulated`, and `pnpm --filter @agent-evals/web dev`. The simulated runner plays
the mock model's scripts without Hermes. [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md) has a guided tour,
the queries for watching a run in Postgres, and the demo script.

## How I built this

I built it as a team of one, with AI as the force multiplier.

- **Product and design first.** Before building screens I wrote down who it is for and what it
  must not be ([PRODUCT.md](apps/web/PRODUCT.md)), a design system
  ([apps/web/DESIGN.md](apps/web/DESIGN.md)), and a design doc whose decision log records what
  I chose and what I cut, with reasons: no task editor (tasks are files, reviewed like code),
  two configs per experiment rather than many, polling rather than server-sent events, and no
  LLM judge (checks are mechanical).
- **AI for the breadth.** I defined the problem, the architecture and the acceptance criteria;
  Claude Code did most of the typing under that bar, and I verified the behaviour in the
  running app and in tests.
- **Review as a loop, not a gate.** Each phase was reviewed by separate AI agent sessions that
  saw the code (or screenshots) but not my conclusions: a whole-repo code review, a UI review
  with axe-core and keyboard checks, and a four-role review (hiring panel, staff engineer,
  evaluation science, product design). Each record in [docs/reviews/](docs/reviews/) lists what
  was found and what changed. Examples: a lease that lapsed during slow checks, spend that went
  uncharged when an attempt was abandoned, a polling bug that could freeze the live view, and
  the "stayed the same" verdict the brief asks for, which the statistics couldn't give until
  an equivalence margin was added.

## Docs

- [docs/DESIGN.md](docs/DESIGN.md): the design, with the decisions and what was rejected
- [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md): a guided tour of the code and the demo
- [docs/EXPERIMENT.md](docs/EXPERIMENT.md): the pre-registered experiments
- [docs/COSTS.md](docs/COSTS.md) and [docs/LIMITS.md](docs/LIMITS.md)
- [suites/README.md](suites/README.md): how to write a task
- [apps/web/DESIGN.md](apps/web/DESIGN.md): the interface's design system
- [docs/reviews/](docs/reviews/): how the work was reviewed, and what changed because of it
