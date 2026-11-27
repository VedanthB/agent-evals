# Build plan

Working plan for the take-home. The deadline is 2026-11-30 17:52 IST. `DESIGN.md` describes what is built; this file describes the order, what "done" means for each step, and what gets cut if time runs short.

## Milestones

Each milestone ends with its acceptance check passing and a commit.

### M0. Hermes spike (risk first)

- Add Hermes as a submodule at `28ef6e4`, build its Python 3.14 environment with Hermes's own `pm.build_env`, natively first and then in the Docker image.
- Write `runner/hermes_runner.py` and a minimal mock model server.
- Run one real task against the mock and one against OpenRouter (Haiku).

Done when: both runs produce a complete event stream, a final reply, token usage and cost. If the library path fails, fall back to the CLI one-shot with `--format stream-json` and `--usage-file` before building anything on top of it.

### M1. Backend core

- Monorepo skeleton: pnpm workspaces, strict TypeScript, ESLint, Prettier, Vitest.
- `packages/contracts`: zod schemas for tasks, checks, configs, experiments, runs, events.
- NestJS API with database module, SQL migrations, suite and skill import, config revisions.
- Worker: lease loop, RunExecutor, sandbox materialisation, HermesRunner, FakeRunner, retries, timeouts, cancellation, budget stop.
- LISTEN/NOTIFY event bus and SSE endpoints.

Done when: an API end-to-end test creates an experiment with the FakeRunner and every run reaches a final state; the contract test passes against the mock model.

### M2. Scoring and statistics

- All check types, with evidence.
- `packages/stats`: task-level aggregation, t-interval, exact permutation test, Holm adjustment, power and minimum detectable effect, variance split.
- Report endpoint.

Done when: statistics tests match SciPy reference values, and each check type has passing, failing and malformed-input tests.

### M3. UI

- Design tokens and component primitives (`apps/web/DESIGN.md`).
- Experiments list, new-experiment form with estimate, experiment report, run inspector, configs, suites and tasks.

Done when: the full flow works in the browser against the mock config, with no console errors, in both themes and at laptop and phone widths.

### M4. Sample suite and pilot

- Write `suites/agency-ops` (about 15 tasks), the `agency-playbook` skill, scenario memory, check scripts and one judge rubric.
- Pilot: 1 trial × 4 arms on OpenRouter. Fix tasks that are broken, or that carry no signal because every arm passes or every arm fails.

Done when: every task can be passed by at least one arm in the pilot and every check script is exercised.

### M5. Real experiment

- Write the hypotheses in `docs/EXPERIMENT.md` first.
- Full run: 15 tasks × 5 trials × 4 arms, budget cap $40.
- Export the results into a bundled fixture that loads on first start.

Done when: the report shows a verdict for each of the three comparisons, and `docs/EXPERIMENT.md` explains them, including anything surprising found in the traces.

### M6. Docs, QA, review

- `README.md`, finished `DESIGN.md`, `LIMITS.md`, `COSTS.md` with measured numbers.
- Fresh-clone test: `git clone` into a temporary folder, `docker compose up --build`, follow the README exactly.
- Browser QA through Aside, code review, security pass.

Done when: the fresh clone works first time and no review finding rated important is open.

### M7. Video

- A demo script of 3–5 minutes: the problem, configs, launching an experiment, the live report, the verdicts, drilling into a failed run, the docs.
- Record it, and link it from the README.

## Must-have against stretch

Must-have, in priority order:

1. Hermes runner with full trace capture and isolation.
2. Experiment execution with retries, timeouts and the budget cap.
3. Check types: `command`, `answer`, `file-*`, `unchanged`, `trajectory`.
4. Task-level paired statistics and verdicts.
5. Report screen and run inspector.
6. Sample suite, the real experiment, docs, video, single command.

Stretch, only once the must-haves are done:

- `judge` check type. Cut it if it is late; tasks can rely on objective checks.
- Editing tasks as YAML in the UI. The fallback is read-only task view with editing through the files.
- Side-by-side run comparison.
- Offline mock-model config as a user-facing demo. The mock server exists regardless, for the contract test.
- Config option to preload skill content into the prompt instead of relying on `skill_view`.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Hermes environment will not build, natively or in Docker | Medium | High | M0 spike first. Fallback: install from the submodule with `uv` and Python 3.14 directly |
| Runner relies on Hermes internals that behave differently than read | Medium | Medium | Contract test; CLI fallback path in M0 |
| Tasks carry no signal: all pass or all fail | Medium | High | Pilot run in M4, tasks tuned before the full run |
| Mac memory pressure slows Docker builds | High | Medium | Builds through `agent-heavy`; develop natively, build the image once per milestone |
| OpenRouter rate limits or outages during the experiment | Low | Medium | Per-model rate limiter, retries, resumable experiment |
| Spend higher than planned | Low | Medium | Key credit limit, per-experiment budget cap, cost estimate before launch |
| Time | High | High | Cut stretch items in the listed order; never cut tests for statistics and scoring |
