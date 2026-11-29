# Agent Evals architecture

Agent Evals runs the same tasks against two saved Hermes setups and records enough evidence to explain each result. The Vue app is where the operator defines and reviews the work. A NestJS API saves the plan in Postgres. A separate worker runs Hermes, grades the output, and writes the evidence back.

![System diagram showing Vue, NestJS, Postgres, the worker, Hermes, model providers, and grading](images/architecture.svg)

[Open the standalone SVG](images/architecture.svg)

## What the operator configures

| Concept         | What it means in the application                                                                               |
| --------------- | -------------------------------------------------------------------------------------------------------------- |
| **Suite**       | A named collection of related tasks. It can hold shared starting context for memory-enabled runs.              |
| **Task**        | A prompt, optional input files, and checks that describe a successful output.                                  |
| **Agent setup** | A saved recipe for initializing Hermes. It selects the model, toolsets, skill, memory, and execution limits.   |
| **Experiment**  | A frozen comparison between a baseline and candidate on the same selected tasks and number of trials.          |
| **Run**         | One task, one setup, and one trial. The worker may make another execution attempt after a recoverable failure. |
| **Report**      | A comparison of the stored outcomes with links to each run’s checks, output files, available trace, and logs.  |

Anyone operating the local app can create a suite, add a task, or save an agent setup. The included suites are authored examples for the assignment. For the booking walkthrough, the input is a [committed synthetic CSV](../suites/agency-memory/tasks/assign-requests/fixtures/requests.csv) representing a website export. It has 14 requests with a customer, service, date, and time. The [prompt](../suites/agency-memory/tasks/assign-requests/task.yaml) asks Hermes to write `assignments.csv` with a stylist or `none` for each request. The [task checker](../suites/agency-memory/tasks/assign-requests/checks/assignments.ts) validates the result against the salon rules. See [suite authoring](../suites/README.md) for how the UI and file format work.

## Services and data ownership

| Component                   | Responsibility                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Vue 3 and TypeScript**    | Presents tasks, setups, the planner, reports, and the run inspector. TanStack Query calls the REST API and polls live work.    |
| **NestJS API**              | Serves the built frontend, validates requests, manages catalog records, estimates runs, and reads reports and evidence.        |
| **PostgreSQL**              | Holds the catalog, experiment snapshots, queue and leases, run outcomes, structured events, checks, and artifacts.             |
| **NestJS worker**           | Schedules work within concurrency and budget limits, owns the lifecycle of each attempt, runs the scorer, and records results. |
| **Python and Hermes**       | The Python bridge creates a Hermes `AIAgent`. Hermes owns the prompt and tool loop and calls the selected model provider.      |
| **Anthropic or OpenRouter** | External inference. Provider credentials stay on the backend and go to the runtime for the selected provider.                  |

The API and worker are [separate processes](../compose.yaml) running the same application image with different entry points. The API listens on localhost by default. The worker reaches Postgres and the configured provider. A named Docker volume persists the database across ordinary restarts. The [schema](../apps/api/src/database/schema.ts) uses relational links for suites, tasks, experiments, runs, and evidence, with JSONB for structured definitions, snapshots, and event payloads. Request and event schemas are shared through [packages/contracts](../packages/contracts).

### Database and API

- `suites`, `tasks`, `agent_configs`, and `skills` store the authoring catalog. The experiment holds a snapshot of the definitions and files needed by that comparison.
- `runs` references the experiment and identifies each task, setup, and trial. The row also tracks queue order, attempt number, expiry, outcome, and cost.
- `run_events` stores ordered events for each attempt. `check_results` stores the score, pass flag, and evidence for each check. `run_artifacts` stores captured workspace files, conversation messages, and logs as JSONB.

The planner calls `POST /api/experiments/estimate` and `POST /api/experiments`. The report reads from `GET /api/experiments/:id/report`. The inspector fetches the run, its events using an `after` cursor, and the requested artifact. The [frontend query layer](../apps/web/src/lib/queries.ts) polls active work so each view updates while the worker runs.

## Follow an experiment through the system

### 1. Plan, freeze, and queue

The planner asks the API for a run count, cost estimate, and detectable-effect estimate before launch. In the memory study, 10 tasks × 3 trials × 2 setups created 60 run rows. The [experiment service](../apps/api/src/experiments/experiments.service.ts) freezes the selected task definitions, files, suite context, agent settings, referenced skills, and the Hermes version. A single transaction inserts the snapshot and all queued runs. Later catalog edits can apply to future experiments while the saved experiment still explains exactly what was run.

### 2. Claim work in PostgreSQL

The [scheduler](../apps/api/src/worker/scheduler.service.ts) keeps a bounded number of attempts active. The [run store](../apps/api/src/worker/run-store.ts) uses `FOR UPDATE SKIP LOCKED` to claim a queued run. The worker gets a token and a 60-second lease, renewed every five seconds. If the lease expires, recovery can retry the run within the attempt limit. The token protects result writes from an outdated worker. Provider calls can repeat after an interruption. Admission uses recorded spend plus estimates for in-flight work, so actual charges can exceed the estimate.

### 3. Start Hermes and call the model

The [run executor](../apps/api/src/worker/run-executor.ts) builds a fresh workspace and Hermes home for each attempt. It copies the task inputs, installs the configured skill if selected, and seeds the suite’s starting memory if enabled. For the booking comparison, both setups use Haiku 5.5 and the same task and tools. The candidate starts with the suite’s client facts. That context covers details such as working days, stylist qualifications, and opening hours.

The [TypeScript runner](../apps/api/src/runner/hermes-runner.ts) starts the [Python bridge](../runner/hermes_runner.py) and sends a JSON run specification over stdin. Python initializes Hermes with the selected settings and calls `run_conversation`. Hermes sends requests to the model provider and runs permitted tools in the workspace. The bridge returns structured events as newline-delimited JSON over a dedicated pipe. The worker stores the events it receives, including available tool calls, model usage, and the final reply. Logs use separate stdout and stderr streams.

### 4. Grade and persist

Once Hermes exits, the [executor](../apps/api/src/worker/run-executor.ts) installs the checker files and calls the [scorer](../apps/api/src/scoring/checks.ts). Checks can inspect files, run a trusted checker command, look at the final reply, or use the tool history. All required checks must pass for a run to pass. The numerical score is weighted. The grader applies the same rules to both setups, and it uses no model calls.

The [run store](../apps/api/src/worker/run-store.ts) commits the outcome, check evidence, stored artifacts, and recorded spend in a lease-guarded transaction. A task failure and an execution error appear as different outcomes. That is how the run view can show whether Hermes missed a requirement or whether the attempt itself had a problem.

### 5. Compare and inspect

The [report builder](../apps/api/src/reports/build-report.ts) reads persisted outcomes and applies the [paired statistics](../packages/stats/src/index.ts). It averages repeats for each setup within each task, then compares the two task-level rates and summarizes the differences across tasks. For a stopped experiment, the main comparison uses completed trial rounds. Execution errors are visible, excluded from the headline rates, and counted as failures in a separate sensitivity calculation. The report also shows cost and latency. A reviewer can move from the aggregate to a matched task and trial and open each run’s concrete evidence.

In the saved memory study, the baseline passed 0% of the runs and the candidate about 57%. The estimated 95% interval for the improvement was about 23–90 percentage points across these ten tasks. One matched booking trial makes that result tangible. The baseline omitted `assignments.csv`. The candidate produced it and passed the assignment check. See the [paid experiment results](EXPERIMENT.md#results) for the other comparisons and the test design.

## First startup and operating boundary

[Startup](../apps/api/src/startup.service.ts) applies migrations, syncs the bundled catalog, and imports the bundled paid-results archive when enabled. A fresh local install can show the saved experiments and inspect their check evidence with no provider key. Launching additional real runs requires a configured provider key. The standard local entry point is `http://localhost:8080` after following the [setup instructions](../README.md#run-it).

The supported deployment is a trusted local workspace. Checker commands are trusted, the application has no multi-user authentication, and runner isolation is designed for this deployment. Treat separate users, remotely hosted access, and untrusted checker authors as changes to that trust boundary. See the [design decisions](DESIGN.md) and [known limits](LIMITS.md) for details.

## Cursor code stops

| Open with Quick Open (`⌘P`)                           | What to point out                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------- |
| `apps/api/src/experiments/experiments.service.ts:285` | One transaction saves the experiment and its run rows.                          |
| `apps/api/src/database/schema.ts:126`                 | A run belongs to a task, a trial, and a setup. This table also holds the queue. |
| `apps/api/src/worker/run-store.ts:105`                | The worker claims and leases a run.                                             |
| `runner/hermes_runner.py:197`                         | The actual Hermes constructor gets the model, tools, and memory setting.        |
| `apps/api/src/worker/run-executor.ts:567`             | The worker adds the checkers after Hermes exits, then calls the scorer.         |
| `apps/api/src/reports/build-report.ts:105`            | The API turns stored outcomes into a paired comparison.                         |
