# Build plan

Working plan for the take-home. The deadline is 2026-11-30 17:52 IST. `DESIGN.md` describes what is built; this file gives the order, what "done" means for each step, and what gets cut if time runs short.

**Spend gate.** Nothing that costs money runs until the platform is built, reviewed and walked through with Vedanth, and he has approved it. Until then every run uses the offline mock model. The OpenRouter key is not requested before that point. Total paid spend afterwards is capped at $20.

## Phase 1. Build (free, mock model only)

Target: done by Sunday 2026-11-29, 13:00 IST. Each milestone ends with its check passing and a commit.

### M0. Runtime (Sat morning)

- App image `FROM nousresearch/hermes-agent:v0.23.4@sha256:ef0650d5…`. Node 26 is already in it; add pnpm.
- `runner/hermes_runner.py`: run spec on stdin, events on fd 3, treatment check, the `--describe` mode.
- Mock model server speaking the OpenAI chat-completions protocol with scripted tool calls.
- Contract test: the real runner and real Hermes against the mock, in the image.

Done when the contract test passes: a complete event stream, files written in the workspace, usage fields present.

### M1. Backend core (Sat)

- Monorepo: pnpm workspaces, strict TypeScript, ESLint, Prettier, Vitest, CI workflow.
- `packages/contracts`: zod schemas for tasks, checks, configs, experiments, runs, events.
- Drizzle schema and migrations, the nine tables in DESIGN §9.
- Import of suites, skills and configs at start-up.
- Experiment creation with snapshot.
- Worker:
  - leases with fencing, heartbeat, process groups, timeouts;
  - retries, cancellation, budget stop;
  - slot-user sandbox, network split;
  - redaction.

Done when the API end-to-end test passes with the FakeRunner (every run reaches a final state, the lease and fencing tests pass, the sandbox tests pass), and one experiment completes against the mock model.

### M2. Scoring and statistics (Sat evening)

- All check types with evidence; the exit-reason table; rescore command.
- `packages/stats`: task-level paired t, per-config metrics, pass^k, detectable effect, edge cases.
- Report endpoint, including the errored-run sensitivity analysis.

Done when the statistics tests match SciPy reference values and every check type has passing, failing and malformed-input tests.

### M3. UI (Sat night to Sun morning)

- Design tokens and primitives (`apps/web/DESIGN.md`).
- Experiments list with no-key banner; launch form with cheap preset, estimate and confirmation; experiment report; run inspector; configs list and form; read-only suites and tasks.

Done when the full flow works in the browser against the mock config with no console errors, at laptop and tablet widths.

### M4. Sample suites (in parallel with M2 and M3)

- `agency-skills`, `agency-memory`, `agency-core`: about 10 tasks each, with fixtures, checks and a reference solution.
- The `agency-playbook` skill, scenario memory with stale and distractor entries, and the five configs.

Done when every task's self-test passes: the reference solution passes, the untouched fixtures fail.

## Phase 2. Review and walkthrough (Sun 13:00–16:00)

- Code review and security pass; browser QA through Aside; fresh-clone test of `docker compose up --build`.
- Walk Vedanth through the running system using the mock model: what each part does, how a run is scored, how the verdict is computed, how it maps to the brief (DESIGN §2).
- Write the pre-registration in `docs/EXPERIMENT.md`: hypotheses, primary metric, decision rule, E3 sizing rule.

Done when no important review finding is open and Vedanth approves the first paid run.

## Phase 3. Paid experiments (Sun afternoon and evening, only after approval)

- Vedanth puts a $20 credit limit on the OpenRouter key and provides it through a secure prompt.
- Pilot: one trial per task on the Haiku configs, plus a five-task Sonnet smoke run, about $2. It measures the real cost per run. Tasks are fixed only under the arm-blind rules in DESIGN §12.
- Commit the task hashes. Run E0, E1 and E2 (about $3), then E3, sized by the cost-only rule to fit what remains of $20.
- Export the results into `results/` so they load on first start.

Done when all four reports show a verdict, total spend is under $20, and the key's actual usage is recorded.

## Phase 4. Write-up and video (Mon until 15:00, buffer to 17:52)

- `docs/EXPERIMENT.md` with results and what the traces showed.
- `docs/COSTS.md` with measured numbers, `docs/LIMITS.md`, finished README and DESIGN.
- Final fresh-clone test.
- Video, 3–5 minutes: the problem, configs, launching an experiment, the live report, the verdicts, drilling into a failed run, the docs. Linked from the README.

## Must-have against stretch

Must-have, in priority order:

1. Hermes runner with full trace capture, the treatment check and the sandbox.
2. Experiment execution with leases, retries, timeouts, cancellation and the budget cap.
3. Check types `command`, `answer`, `file-*`, `unchanged`, `trajectory`, plus task self-tests.
4. Paired task-level statistics and verdicts.
5. Report screen and run inspector.
6. Mock model config and the no-key path.
7. Sample suites, the four experiments, docs, video, single command.

Stretch, only once the must-haves are done, cut in this order:

- `judge` check type.
- Config form (fallback: configs as YAML files only).
- OpenAPI page polish.
- Skill preloading as a config option.

## Risks

| Risk                                                                | Likelihood | Impact | Mitigation                                                                                       |
| ------------------------------------------------------------------- | ---------- | ------ | ------------------------------------------------------------------------------------------------ |
| Runner relies on Hermes internals that behave differently than read | Medium     | Medium | Contract test in M0, against the pinned image                                                    |
| Slot-user sandbox fights the Hermes image (permissions, home paths) | Medium     | Medium | Built and tested in M1, with FakeRunner probes before any real run                               |
| Tasks carry no signal: all pass or all fail                         | Medium     | High   | Self-tests, then the pilot, then the arm-blind fix rules                                         |
| Mac memory pressure slows Docker builds                             | High       | Medium | Builds through `agent-heavy`; one image build per milestone                                      |
| Real cost per run higher than planned                               | Medium     | Medium | E3 is sized after the pilot measures cost; $20 hard cap on the key                               |
| Time                                                                | High       | High   | Cut stretch items in the listed order; never cut statistics or scoring tests, or the walkthrough |
