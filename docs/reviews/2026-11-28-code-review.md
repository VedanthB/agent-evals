# Code review, 2026-11-28

An independent, read-only review of the whole repository, run by a separate agent that was
given the code and the brief but not the author's conclusions. It read the docs for intent,
then the uncommitted UI work, the web app, the API and worker, and the shared contracts, and
checked library behaviour in the installed sources where it mattered. Every finding below was
then re-checked against the code before anything was changed.

## Overall

The structure was judged good: a clean split into contracts, statistics, API and worker, web
app and runner; thin controllers with validated input; a worker built like a real job system
(the runs table as the queue, `SKIP LOCKED` claims, lease-fenced writes); and statistics that
treat the task as the unit, with the verdict taken from the interval. The weakest areas were
the seam between API and UI (read models not enforced by the shared types), liveness (polling
and leases), and a budget promise stronger than the code.

## Findings and what happened

| #   | Finding                                                                                                                                                      | Status                                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| 1   | Two live queries decided whether to keep polling from another query's data, which vue-query never re-evaluates, so the Runs tab or a live trace could freeze | Fixed: each polls from its own data until done                                                                |
| 2   | The run's lease was renewed only while the agent ran, not during checks, so a slow check could get a scored run re-run and billed again                      | Fixed: one lease keeper covers the whole attempt                                                              |
| 3   | Spend from abandoned attempts was not charged, unpriced models reserved $0, and the UI promised a hard cap                                                   | Fixed: every exit path charges what was spent, unpriced models are refused, the copy says what really happens |
| 4   | The run inspector and task panel showed the catalog's current task, not the version the run saw                                                              | Fixed: they read the task from the experiment's snapshot                                                      |
| 5   | Duplicating a running experiment kept overwriting the form as the source updated, and dropped a task subset                                                  | Fixed: copied once, subset kept                                                                               |
| 6   | "Retry errored" on a budget-stopped experiment silently turned errored runs into not-run ones                                                                | Fixed: refused with a clear message, button hidden                                                            |
| 7   | The estimate used a normal approximation for the detectable effect, the verdict a t-test, so they disagreed at small sizes                                   | Fixed: one function everywhere                                                                                |
| 8   | The new Tasks page had no error or empty states                                                                                                              | Fixed                                                                                                         |
| 9   | The search menu downloaded every task's files on every page                                                                                                  | Fixed: a small task index endpoint                                                                            |
| 10  | The live trace was re-downloaded from the start on every poll                                                                                                | Fixed: a cursor by row id (a `seq` cursor would skip events after a protocol error, whose seq is synthetic)   |
| 11  | A suite-level turn limit was shown in the UI but never applied                                                                                               | Fixed: removed; the turn limit is the config's, a task may override it                                        |
| 12  | A malformed id reached Postgres and returned 500                                                                                                             | Fixed: validated at the edge (422)                                                                            |
| 13  | Shared read-model types were not enforced on the API side                                                                                                    | Partly fixed (catalog, tasks, trace pages); the rest is in [LIMITS.md](../LIMITS.md)                          |
| 14  | The config diff was written twice, in the API and the web                                                                                                    | Fixed: one function in the contracts, a test pins the labels to it                                            |
| 15  | Row-click handlers (6 copies), task URLs (about 10 ways) and a copied task table                                                                             | Fixed: `useRowLink`, `taskPath`, `SuiteTaskTable`                                                             |
| 16  | Module boundaries: a mapper and the pairing code lived in the wrong module; `create` planned twice; catalog returned raw rows                                | Fixed                                                                                                         |
| 17  | Two oversized views; a dead hook; inconsistent URL state                                                                                                     | Hook and URL state fixed; view size is in LIMITS.md                                                           |
| 18  | Staggered entrances bypassed the app's motion settings                                                                                                       | Fixed: shared motion constants                                                                                |
| 19  | Smaller UI issues: tab state held twice, index-based tiles, hard-coded sample ids, leftover copy                                                             | Fixed                                                                                                         |
| 20  | Unbounded snapshot cache, a dead worker shown as idle, `1 min 60 s`, the candidate colour used as a generic accent                                           | Fixed                                                                                                         |

The review also found that the README, LIMITS.md, COSTS.md, EXPERIMENT.md and the CI workflow
promised by the design did not exist yet. They have been written; the experiment results wait
for the paid runs.

## Verification after the fixes

Type checks (API and web), oxlint (300 files, no findings), ESLint, Prettier, unit tests
(stats 14, API 94, web 14) and the API end-to-end suite against real Postgres (14) all pass.
