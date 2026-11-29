# Agent Evals system design

Agent Evals gives two Hermes Agent setups the same work, scores each run with task-specific checks, and reports the paired difference with its uncertainty. A reviewer can open the report, choose a task and trial, and see the files and checks behind the result. The shipped example compares Claude Haiku 5.5 with client memory off and on.

[System architecture](#4-architecture) · [Recorded experiment](#results) · [Operating costs](#17-costs) · [Known limits](#19-known-limits) · [Run locally](#13-running-locally)

## 1. Problem

Changing a model, a skill, or memory can help on some tasks and hurt on others. A single successful run says little about the change. This system repeats the same tasks under both setups, records what the agent actually did, and gives the reviewer a way to distinguish a meaningful change from inconclusive evidence.

## 2. Requirements coverage

| Requirement               | Where to see it                                                                                           |
| ------------------------- | --------------------------------------------------------------------------------------------------------- |
| Define tasks and scoring  | **Tasks** shows the prompt, input files, and grading rules. **Add task** creates a local task.            |
| Configure Hermes          | **Agents** shows a setup's model, skills, memory, tools, and limits. **New agent setup** creates a setup. |
| Run a comparison          | **Plan experiment** selects the two setups, task subset, trials, and budget.                              |
| Compare performance       | The report shows pass rates, the paired difference and interval, cost, and latency.                       |
| Inspect an individual run | A matched trial opens its checks, conversation, tool trace, and captured workspace.                       |
| Review a real experiment  | [Results](#results) explains the memory comparison and links the raw evidence.                            |

The application uses NestJS, Vue 3, and TypeScript. It runs with one Docker Compose command. The working-system video is a separate deliverable.

## 3. Concepts

A **suite** groups tasks and can supply shared client facts. A **task** defines one prompt, its starting files, and its checks. An **agent setup** chooses a model, toolsets, skills, and memory settings for one Hermes session. An **experiment** freezes two setups and a selected task set. A **run** is one task × one setup × one trial. Infrastructure retries are execution attempts of the same run.

## 4. Architecture

![Vue calls the NestJS API. PostgreSQL stores plans, runs and evidence. A separate worker invokes Hermes and grades its output.](images/architecture.svg)

| Boundary                                         | Responsibility                                                                                                                       |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| [Vue application](../apps/web/src)               | Author and inspect tasks and setups, plan a comparison, and browse reports and run evidence.                                         |
| [NestJS API](../apps/api/src/main.ts)            | Serve the built UI and REST API, validate requests, estimate experiments, freeze inputs, enqueue runs, and assemble reports.         |
| [PostgreSQL](../apps/api/src/database/schema.ts) | Store the catalog, experiment snapshots, run queue and leases, events, scoring evidence, and artifacts.                              |
| [NestJS worker](../apps/api/src/worker.ts)       | Claim runs, maintain leases, launch a Hermes process, collect evidence, and commit outcomes.                                         |
| [Python bridge](../runner/hermes_runner.py)      | Initialize the pinned Hermes runtime and exchange structured events with the worker. Hermes sends model requests and executes tools. |
| [Shared packages](../packages)                   | Use Zod contracts for boundary data and pure statistics functions for paired analysis.                                               |

The API and worker are separate processes from the same image. The API handles short HTTP requests while the worker owns long-running execution. Postgres is also the queue, which lets the API save the experiment snapshot and all of its run rows in a single transaction.

### Flow of one experiment

1. **Plan.** The API validates the selected task set and setups, then returns a run count, estimate, and any launch blocker.
2. **Freeze and enqueue.** Launch stores the exact tasks, suite context, configs, skills, and Hermes version. The same transaction inserts every run.
3. **Execute.** A worker claims one run, gives the attempt a fresh workspace and Hermes home, and streams structured events to Postgres.
4. **Grade.** Once Hermes exits, the worker supplies the checks and grades the captured output. It stores the checks, artifacts, and final outcome.
5. **Compare.** The API builds the report from stored outcomes. The reviewer can follow a task and trial back to either run.

```mermaid
sequenceDiagram
    participant UI as Vue app
    participant API as NestJS API
    participant DB as PostgreSQL
    participant W as Worker
    participant H as Hermes
    UI->>API: Estimate, then start the experiment
    API->>DB: Save snapshot and paired run rows atomically
    W->>DB: Claim a run and acquire its lease
    W->>H: Start with the saved setup and task
    H-->>W: Stream tool events, reply, and usage
    W->>W: Grade the finished workspace
    W->>DB: Save outcome, check evidence, and files
    UI->>API: Open report or individual run
    API->>DB: Read the saved evidence
    API-->>UI: Return comparison or run detail
```

## 5. Hermes integration

The [worker adapter](../apps/api/src/runner/hermes-runner.ts) starts one Python process per attempt. It sends a run specification as JSON on stdin. The bridge sends newline-delimited events over file descriptor 3 and keeps stdout and stderr available for logs. The process group gives the worker a handle for timeout and cancellation.

### Agent config to Hermes

The worker copies the task fixtures, prepares a fresh Hermes home, installs the chosen skills, and seeds suite facts when memory is enabled. The Python bridge passes the model and provider, toolsets, memory flag, and turn limit to Hermes `AIAgent`, then calls `run_conversation`. Enabling memory also enables the Hermes memory tool. The run records treatment evidence so a configured skill or memory load can be checked.

### Isolation

A Docker worker slot has its own unprivileged OS user. Each attempt gets a private workspace and Hermes home inside a worker-owned parent that the slot can traverse. The runtime separates the agent from the application directory and supplies grading files after agent execution. [Section 15](#15-security) explains the local trust boundary.

### Version pinning and the contract test

The [Dockerfile](../Dockerfile) pins Hermes **v0.23.4** by image digest at commit `8fc0374`. The bridge relies on Hermes callbacks, usage counters, the cached system prompt, and its run result. The contract tests drive that pinned runtime against a scripted model and check the event stream, workspace output, and cancellation. They provide an upgrade check without model spend.

## 6. Tasks and scoring

### Task format

The UI creates suites with optional starting memory and saves tasks with a prompt, an optional UTF-8 input file, and a required reply or output-file check. The API assigns a stable identifier when the task is saved, so names can repeat. Version-controlled tasks in [suites/](../suites) can add multiple files and custom checks.

```text
suites/<suite>/suite.yaml
suites/<suite>/tasks/<task>/task.yaml
suites/<suite>/tasks/<task>/fixtures/   starting files
suites/<suite>/tasks/<task>/checks/     trusted grader scripts
suites/<suite>/tasks/<task>/solution/   reference output for fixture tests
```

The [booking task](../suites/agency-memory/tasks/assign-requests/task.yaml) starts with [14 synthetic booking requests](../suites/agency-memory/tasks/assign-requests/fixtures/requests.csv). Hermes is asked to write `assignments.csv` with a qualified, available stylist or `none` for each request. The [checker](../suites/agency-memory/tasks/assign-requests/checks/assignments.ts) applies the same salon rules to both setups. It accepts equivalent names and unassigned values and evaluates the requested IDs, so a pass checks the assignments more directly than exact CSV format conformance.

### Checks

[Supported checks](../packages/contracts/src/definitions.ts) cover replies, file presence and contents, JSON structure, unchanged fixtures, tool trajectories, and trusted commands. The [scorer](../apps/api/src/scoring/checks.ts) determines pass or fail from required checks and calculates a weighted score for partial credit. It stores each check's evidence. The command checker can return a score and the reason it passed or failed.

### Outcomes and failures

A judged run is **passed** or **failed**. An execution failure is **errored**. A stopped run may be **cancelled**. This keeps a provider or sandbox error visible separately from a task the agent attempted and failed.

### Task self-tests

The task self-tests run the same scorer with reference outputs and with untouched inputs. The CRM suite also includes wrong-answer decoys to test that the grading rules reject plausible mistakes.

## 7. Execution

The [run store](../apps/api/src/worker/run-store.ts) claims a queued row with PostgreSQL row locking and `SKIP LOCKED`. The worker receives a lease token and a 60-second lease and renews it every five seconds. Writes for the active attempt are fenced by that token. Expiry recovery can requeue a run and prevents an old worker from writing over its replacement.

The scheduler interleaves the two setups by task and trial. The worker retries eligible execution errors within a three-attempt limit. A user cancellation stops new claims and signals active runs. Every claim reserves the run's estimated cost against recorded and in-flight spend. Run results and grading evidence are saved in a transaction. Anticipated cost and actual provider charges can differ, as described in [Section 17](#17-costs).

## 8. Statistics

The analysis unit is the **task**. For each task, trials are averaged within each setup, then the baseline rate is subtracted from the candidate rate. The mean of those differences gives the reported lift. The [statistics package](../packages/stats/src/index.ts) computes a paired 95% t interval across tasks. A directional verdict requires enough paired tasks and an interval that excludes zero. Practical equivalence requires the interval to overlap zero and fit within the configured ±10-point margin. When every task ties, the report explains the lack of observed spread. A constant nonzero difference uses an exact sign test. A comparison with fewer than six paired tasks shows insufficient data.

The primary pass rates use judged runs. The report includes a sensitivity calculation counting execution errors as failures. For a cancelled or budget-stopped experiment, the primary comparison uses complete trial rounds. Weighted scores, cost, and latency are reported alongside pass rate.

## 9. Data model

| Records                                        | Purpose                                                                                         |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `suites`, `tasks`, `agent_configs`, `skills`   | Editable catalog and imported definitions.                                                      |
| `experiments`                                  | Hypothesis, arm IDs, budget, status, and immutable launch snapshot.                             |
| `runs`                                         | One row per task, arm, and trial. Holds queue state, attempt, lease, outcome, and usage.        |
| `run_events`, `check_results`, `run_artifacts` | Ordered evidence by run and attempt. Artifacts store the captured workspace, messages, and log. |

[Drizzle schema](../apps/api/src/database/schema.ts) and [SQL migrations](../apps/api/drizzle) own the persistent shape. Startup applies migrations, synchronizes the file-backed catalog, and imports missing finished bundles. The import is repeatable, so a fresh review install starts with the recorded data.

## 10. API

The planner uses `POST /api/experiments/estimate` and `POST /api/experiments`. Reports are served at `GET /api/experiments/:id/report`; run details, events, and artifacts are under `/api/runs/:id`. Trace events have an `after` cursor. The frontend polls active work while the worker is running.

## 11. UI

The workflow follows **Overview → Tasks → Agents → Plan experiment → Report → Run**. The report pairs the result with its uncertainty and provides a matched trial as an entry into the evidence. The inspector separates checks, tool trace, conversation, and files. Vue Router keeps the views addressable, TanStack Query manages API state, and Tailwind with shadcn-vue and Reka UI provides the interface primitives. The style uses semantic OKLCH colours and respects reduced-motion settings.

## 12. Sample suites and experiments

The repo includes 70 workspace tasks and four CRM pilot tasks used in validation. The recorded comparisons cover an A/A calibration, a playbook skill, client memory, and a model change. The separate CRM follow-up broadens the task families with 40 main tasks and four pilot tasks across contacts, reconciliation, scheduling, and reporting. Its paid comparison is planned.

The original experimental plan and input freeze are preserved in Git at `af3028d`, before the results import commit `1163606`. The [frozen-input manifest](analysis/frozen-inputs-2026-11-28.json) and [analysis scripts](analysis) are retained for reproducibility. The CRM follow-up protocol is preserved at `c013271`.

## Results

### Client memory with Claude Haiku 5.5

On November 28, 2026, the platform ran the same ten synthetic client tasks three times per setup. The baseline was Claude Haiku 5.5 with memory off. The candidate enabled Hermes client memory, which supplied the suite's client facts and enabled the memory tool. Both used the same model and task definitions. There were **60 judged runs**.

| Recorded measure             | Memory off | Client memory on |
| ---------------------------- | ---------: | ---------------: |
| Passed runs                  |       0/30 |            17/30 |
| Pass rate                    |         0% |            56.7% |
| Mean weighted score          |       4.9% |            88.3% |
| Estimated model cost per run |    $0.0029 |          $0.0017 |

Across the ten paired tasks, the estimated improvement was **+56.7 percentage points**, with a **95% interval of +22.9 to +90.5 points**. This is a positive control on tasks designed to use client facts. It demonstrates that the platform detects a change and traces it back to the work. The interval is wide and describes this suite.

**Inspect the booking trial.** The [baseline run](http://localhost:8080/runs/9d9e4525-f2eb-480e-a75e-2822c6fafd64) failed the required check because `assignments.csv` was missing. The [candidate run](http://localhost:8080/runs/faab054f-4a60-4d04-a498-ef35accf60ce) produced the CSV and passed all 14 assignments. The matched trial uses the same task and trial number.

The bundled archives redact unrelated email addresses captured in Hermes tool traces and conversation artifacts. Task and setup snapshots, outcomes, grading checks, and model costs are preserved.

[Open the saved report](http://localhost:8080/experiments/94feae33-a3c5-4d90-8dfb-b84a2e739708) · [Raw memory experiment](../results/e2-memory.json) · [All four archived comparisons](../results/)

## 13. Running locally

Run `docker compose up --build` and open [localhost:8080](http://localhost:8080/). Docker Compose starts the web/API service, database, and worker. The host port binds to loopback. Reviewers can open the saved reports and run evidence without a provider key. To run a new paid comparison, configure the intended provider in [.env.example](../.env.example) and review the planner's estimate.

## 14. Testing

| Layer                     | Coverage                                                                                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace checks          | `pnpm verify` runs formatting, build of shared packages, lint, type checking, and the unit and fixture tests.                                            |
| Postgres integration      | [API tests](../apps/api/test) exercise catalog import, run lifecycle, leases, retry, budget reservations, and archived evidence.                         |
| Hermes contract and smoke | [Contract tests](../apps/api/test/contract) and the [Compose smoke test](../scripts/compose-smoke.sh) exercise the pinned runtime with a scripted model. |
| Browser                   | [Playwright tests](../apps/web/e2e) cover plan, run, report, and inspection, plus history and saved-plan loading.                                        |

The local release review recorded **292 unit and fixture tests, 26 Postgres integration tests, eight Hermes contract tests, and three browser tests passing**. A fresh keyless Compose instance imported all four archived reports. The release review ran a 20-run browser comparison through real Hermes with the offline model. The CI browser smoke test exercises one matched pair and inspects its saved run evidence.

## 15. Security

The supported deployment is a trusted, single-operator workspace. Provider keys come from the server environment and are passed to the Python runner via its input spec. Known provider keys are redacted from captured output. The worker and API use separate Compose networks with access to Postgres. The worker can reach model providers, and the agent shell shares its network, including the worker-side Postgres network. File permissions isolate slots, while the deployment still trusts the configured models, check authors, and local operator.

A shared or adversarial deployment would require stronger isolation, mediated model credentials and egress, access controls, and tenant-safe storage.

## 16. Observability

The health endpoint reports Postgres, Hermes availability, whether provider keys are set, and queue activity. The worker logs attempt starts and outcomes. Reports and run inspectors expose the corresponding persisted events, usage, checks, and files.

## 17. Costs

Opening the saved results makes no model calls. Local compute and storage are supplied by the host. For a new experiment, the planner models six calls with roughly 120,000 input and 3,000 output tokens per run, before cache savings. The figures use the [rates bundled with the app](../apps/api/src/models/anthropic-models.ts).

| Example                            | Runs | Planning estimate | Recorded model cost |
| ---------------------------------- | ---: | ----------------: | ------------------: |
| Haiku 5.5                          |    1 |           $0.0135 |      Varies by task |
| Sonnet 5.5                         |    1 |             $0.27 |      Varies by task |
| Client memory comparison           |   60 |             $0.81 |             $0.1372 |
| Haiku vs Sonnet comparison         |   60 |             $8.51 |             $0.9579 |
| Four bundled Anthropic comparisons |  240 |            $10.94 |               $1.35 |

Recorded costs are computed from provider usage and the rate card. They are estimates of token spend. A provider invoice is the billing source of truth. The worker reserves estimates before starting attempts, and attempts already in flight can finish above their reservations. The app blocks an unpriced model or a paid launch whose provider key is absent.

## 18. Assumptions

- One trusted operator runs the stack locally and reviews a fixed, synthetic task set.
- Task authors define correct outputs and own the check quality. A pass is conditional on those checks.
- A comparison changes a named setup setting and shares the same task definitions across arms.
- Repeated trials capture run-to-run variation. Inference uses distinct tasks as the observations.

## 19. Known limits

- **Evidence.** Small suites produce wide intervals. A ceiling result can leave too little variation to distinguish two setups. Benchmarks should represent the work a team actually cares about.
- **Execution.** Worker capacity and retry handling are local. Shutdowns can consume an attempt, and provider failures can reduce the number of judged pairs.
- **Grading.** Deterministic checks surface the evidence they were written to measure. A weak check can miss a wrong answer.
- **Cost.** Rates change and cache behaviour varies. The budget is a scheduling guard based on estimates. Actual spend depends on in-flight calls and provider billing.
- **Deployment.** The app has no multi-tenant identity or authorization layer. File-based sandboxing is suitable for this trusted localhost deployment. Stronger network and credential isolation are required for hostile agents.
