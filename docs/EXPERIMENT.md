# Experiments: pre-registration

**Status: frozen on 2026-11-28, before the pilot.** The content hashes of every suite, task,
skill and paid config are committed in
[analysis/frozen-inputs-2026-11-28.json](analysis/frozen-inputs-2026-11-28.json). V in the
E3 rule was fixed at $2 after the pilot and before E3 started, while no E3 result existed.
Results go under [Results](#results), with nothing above that heading changed except the
change log.

## What is being tested

|     | Question                              | Baseline         | Candidate         | Suite         | Expected               |
| --- | ------------------------------------- | ---------------- | ----------------- | ------------- | ---------------------- |
| E0  | Does the platform invent differences? | `haiku-baseline` | an identical copy | agency-core   | Same, or no difference |
| E1  | Does adding the playbook skill help?  | `haiku-baseline` | `haiku-playbook`  | agency-skills | Better                 |
| E2  | Does turning on memory help?          | `haiku-baseline` | `haiku-memory`    | agency-memory | Better                 |
| E3  | Is Sonnet worth its cost over Haiku?  | `haiku-baseline` | `sonnet-baseline` | agency-core   | Not stated in advance  |

- **E0 is the calibration.** Both arms run the same config. Besides its verdict, its runs are
  re-split: each task's six runs are pooled and dealt into random three-and-three halves 2,000
  times, and the share of splits that give "better" or "worse" must stay near 5% or below.
  One A/A verdict alone is a single draw and proves little. The re-split script,
  [`analysis/aa_resplit.py`](analysis/aa_resplit.py), was written and committed before E0
  ran; it applies the platform's own verdict rule to every split.
- **E1 and E2 are positive controls.** By construction the candidate has information the
  baseline lacks, so they show the platform detects a real effect and explains it run by run.
  They are reported as controls, not findings. What is genuinely uncertain, and measured, is
  whether the agent loads the skill (skill uptake), and whether it applies the current fact
  when memory also holds superseded and look-alike entries.
- **E3 is the headline.** Its outcome is not known in advance.

All configs use the same toolsets (`terminal`, `file`, `todo`, `skills`), reasoning off and a
20-turn limit. Haiku is `claude-haiku-5-5` and Sonnet is `claude-sonnet-5-5`, both called
directly on the Claude API, so every call is served by Anthropic and none can drift to another
upstream mid-experiment. "Reasoning off" is `thinking: disabled` on Haiku and `between_tools`
on Sonnet, the lowest setting Sonnet 5.5 accepts: no thinking before it answers, only short
notes between tool calls. Hermes is v0.23.4 (commit `8fc0374`), pinned by image digest. Which
arm of each task-and-trial pair runs first is decided by a hash of the ids, so neither arm is
always first.

## Analysis, fixed now

- **Unit of analysis: the task.** Each task's pass rate is the share of its trials that passed.
  Trials of one task are not independent, so runs are never pooled as if they were.
- **Primary metric: pass rate**, compared task by task: a paired t-test on the per-task
  differences (candidate minus baseline), with a 95% interval.
- **Verdict.** Better if the interval is above zero, worse if below. Same if it includes zero
  and lies within ±10 points, the smallest difference treated as mattering. No detectable
  difference if it includes zero but is wider. The report always states the smallest
  difference the experiment could detect.
- **E3 decision rule:** Sonnet is worth it when its extra pass rate is worth more
  than its extra cost: Δpass × V > Δcost per task, where V, the value of one more passed task,
  is set at $2, roughly what it costs a person to notice and fix a failed agent task. The
  rule is applied to the whole 95% interval of Δpass: _worth it_ if even the low end clears
  the cost, _not worth it_ if even the high end doesn't, _inconclusive_ otherwise. At the
  planning prices (Δcost ≈ $0.26 per task) the break-even is about 13 points. The report's
  cost per passed run is shown beside it.
- **Stopping.** No verdict is read before an experiment completes; while it runs the report
  says "so far". A cancelled or budget-stopped experiment is exploratory, analysed on its
  complete trial rounds only. Errored runs are retried automatically (three attempts in all);
  I don't retry them by hand after seeing results.
- **Errored runs** (provider or platform failures, not the agent's) are left out of pass rates.
  The report repeats the comparison counting them as failures. If any arm has errored runs,
  the write-up also gives the best and worst case: one arm's errored runs counted as passes
  and the other's as failures, then the reverse.
- **Secondary metrics,** reported but not used for the verdict: mean score (partial credit),
  pass^k (every trial passed), cost per run, cost per passed run (spend of every finished run
  divided by the passes), duration, model calls and tool calls, and for E1 skill uptake.

## Design

- **Trials:** 3 per task.
- **Suites are frozen before the pilot.** The pilot runs one trial per task of the three Haiku
  comparisons: agency-core as A/A (two Haiku trials per task), agency-skills and agency-memory
  with their candidates, 60 runs in all. It may only fix broken checks and infrastructure
  failures. A task is reworked as too easy or too hard only if it is at ceiling or floor across
  two pilot trials, and E3's suite is not reworked for difficulty at all, so the pilot can't
  shape the headline. Every change is logged below. Pilot runs are excluded from the analysis.
- **No separate Sonnet cost check.** It was planned as five Sonnet tasks before E3; the smoke
  test measured a Sonnet run instead, and every experiment has a hard budget (see the change
  log).
- **E3 stays on agency-core.** The skills and memory suites would dilute it: both arms lack the
  skill and the memory by design. More E3 power comes only from new core tasks written and
  hashed before the pilot.

## Planned spend

At the planning figures in [COSTS.md](COSTS.md): about $0.0135 per Haiku run and $0.27 per
Sonnet run (120k input and 3k output tokens, no cache savings).

| Step                                           | Runs                 | Estimate   |
| ---------------------------------------------- | -------------------- | ---------- |
| Smoke test (done: $0.049 measured)             | 1 Haiku + 1 Sonnet   | $0.28      |
| Pilot (Haiku, 1 trial)                         | 60                   | $0.81      |
| E0, E1, E2 (10 tasks × 3 trials × 2 arms each) | 180                  | $2.43      |
| E3, option A: agency-core, 10 tasks × 3 trials | 30 Haiku + 30 Sonnet | $8.51      |
| **Total with option A**                        |                      | **$12.03** |

These are planning figures, which assume no caching; the smoke test's runs cost about 18% of
them. The cap for everything is $20. Each experiment also gets its own budget in the app, and
the worker starts no run once the next one would pass it.

## Power

Detectable difference at 80% power, with the planning spread of 0.35 in per-task differences
(a spread that already includes the noise of 3 trials; fewer trials per task widen it):

| Tasks | Detectable pass-rate difference |
| ----- | ------------------------------- |
| 6     | about 50 points                 |
| 10    | about 35 points                 |
| 20    | about 23 points                 |

So with 10 tasks, E3 detects only a large difference. If Sonnet's real advantage is around 15
points, a 10-task E3 will most likely say "no detectable difference", which means "no
difference of 35 points or more", not "no difference", and the report says so.

## Decisions

1. **E3 size: option A, confirmed 2026-11-28.** Agency-core as it is, 10 tasks × 3 trials,
   about $8.51, detects about 35 points. Option B was to write 10 more agency-core tasks and run
   20 tasks × 2 trials, about $11.34, detecting about 23 points; it buys real power but needs
   the new tasks, with fixtures, checks, solutions and self-tests, written and hashed first.
2. **V, the value of a passed task,** in the E3 rule: **$2, confirmed 2026-11-28** after the
   pilot and before E3 started.
3. **The E3 candidate model: Sonnet 5.5, confirmed.** The smoke test measured a Sonnet run at
   $0.047, far inside the budget.

## Change log

- **2026-11-28, before any paid run.** The paid configs moved from OpenRouter (pinned to the
  Anthropic upstream) to the Claude API directly: same models, same list prices, one upstream
  by construction. While wiring it I found that Hermes turns on OpenRouter's response cache by
  default, which would have replayed one trial's first reply into the next; it is now pinned
  off for any OpenRouter config.
- **2026-11-28, smoke test added before the pilot.** One Haiku run and one Sonnet run of
  `agency-core/lead-source-conversion`, to prove the Claude API path end to end. Only its
  errors and cost are looked at; it is excluded from every analysis. Its first attempts
  stopped before any model call on a sandbox bug (the runs folder was root-only), fixed and
  covered in CI; then both runs completed, for $0.049 in all
  ([COSTS.md](COSTS.md#measured)).
- **2026-11-28, frozen before the pilot.** The 5-task Sonnet cost check is dropped: the smoke
  test measured a Sonnet run ($0.047), and the experiments' budgets bound the spend. The pilot
  is 60 runs, not about 50: an experiment always has two arms, so agency-core runs as A/A. Each
  pilot experiment has a $0.40 budget. V stays proposed until just before E3.
- **2026-11-28, pilot done: nothing changed.** 60 Haiku runs, no errored run, $0.132 in all.
  No check was broken: every failure is a missing or wrong output the check reports correctly.
  No task was reworked. Three findings, recorded before any E0–E3 run:
  - **Agency-core is at ceiling for Haiku:** all 10 tasks passed in both A/A trials. As
    pre-registered, E3's suite is not reworked for difficulty, so E3 can only show Sonnet
    matching Haiku or falling behind on pass rate; its cost rule still applies.
  - **The positive controls are clean:** agency-skills went 0/10 without the playbook and
    10/10 with it; agency-memory 0/10 without memory and 9/10 with it (the miss, inquiry-reply,
    broke two drafting preferences: 131 words for at most 120, and "3pm" for 15:00).
  - **Without the playbook or the client facts, Haiku did not invent them.** In most baseline
    runs it searched for the missing rules, found none, and stopped or wrote a marked
    placeholder instead of guessing. The sandbox held while it searched: the playbook sits in
    `/app` and in other runs' folders, and no baseline agent reached it.
- **2026-11-28, V confirmed at $2,** before E3 started. E0–E3 run as registered: three trials
  per task, budgets of $1 for each of E0–E2 and $4 for E3.

## Results

Run on 2026-11-28: 240 runs, three trials per task, **no errored run**, $1.35 in all. The
exported bundles are in [`results/`](../results/) and load on first start, so every report
and run below can be opened in the app without a key.

| Experiment                    | Baseline | Candidate | Difference, 95% interval    | Verdict           | Spent |
| ----------------------------- | -------- | --------- | --------------------------- | ----------------- | ----- |
| E0: Haiku against itself      | 100%     | 100%      | 0 points (no spread)        | No difference     | $0.12 |
| E1: + agency-playbook skill   | 0%       | 100%      | +100 points (no spread)     | Better, p = 0.002 | $0.14 |
| E2: + memory                  | 0%       | 56.7%     | +56.7 points [+22.9, +90.5] | Better, p = 0.004 | $0.14 |
| E3: Sonnet 5.5 over Haiku 5.5 | 100%     | 100%      | 0 points (no spread)        | No difference     | $0.96 |

Pass rates are per-task means over 10 tasks. With no errored run, counting errors as failures
and the best and worst cases are all the same as the main analysis.

### E0: the calibration, and how much it shows

Both arms passed all 60 runs, so the verdict is "no detectable difference", as expected. The
re-split check ([`analysis/aa_resplit.py`](analysis/aa_resplit.py)) dealt each task's six runs
into random halves 2,000 times: 0% of splits said "better" or "worse", inside the 5% bar. That
is a weak test, though: with every run passing there is no variation to re-split, so E0 shows
the platform invents nothing at ceiling, not how it behaves with noise. The platform's
statistics are tested separately against SciPy (packages/stats).

### E1: the skill (positive control)

Without the playbook Haiku failed every task; with it, it passed every task, in all three
trials. The agent loaded the skill (`skill_view`) in 30 of 30 runs, and the mean score rose
from 0.25 to 1.00. Without the skill, half the runs (15 of 30) searched the machine for the
playbook, found none, and wrote no file rather than invent the agency's rules; the other half
wrote output that broke conventions they couldn't know. The searching is why the baseline also
used more model calls (6.5 against 3.8) and cost more per run ($0.0028 against $0.0018).

### E2: memory (positive control)

Memory took Haiku from 0% to 56.7%, and the score from 0.05 to 0.88. Seven tasks improved and
none regressed, but memory did not make Haiku reliable: two tasks passed only once in three
trials, and three never passed although they scored 0.6 to 0.92. The run inspector shows why,
run by run:

- `cancellation-fees`: in one run the fees were right but keyed by row number instead of
  booking ID, so no row matched; in two, one booking was charged $0.00 instead of $62.50.
- `earliest-slots`: the second offered slot was wrong in two runs.
- `booking-conflicts`: one or two overlapping bookings were missed in two runs.
- `owner-weekly-update`: the update left out the $1,765 revenue in every run.
- `inquiry-reply`: the facts were right, but the reply used "3pm" where the client's drafting
  preference is 24-hour times, and once ran to 150 words for a limit of 120.

This is the uncertainty E2 was there to measure: with superseded and look-alike entries next
to the current ones, Haiku applies its memory imperfectly.

### E3: is Sonnet worth it?

**Not on this work.** Both models passed every one of their 30 runs, so the pass-rate
difference is zero with no spread. Sonnet cost $0.0301 a run against Haiku's $0.0018, 16.7
times as much, for the same result; per passed run the figures are the same. Under the
pre-registered rule (Δpass × $2 > Δcost), Sonnet would have to pass 1.4 more points of tasks to
pay for itself, and the observed difference is zero: **not worth it**.

What this does not show: agency-core turned out to be within Haiku's reach (the pilot said so,
and as pre-registered the suite was not made harder after seeing it). Thirty passes in thirty
runs bound each model's failure rate on these tasks below about 10% (the rule of three), so a
small Sonnet edge is not ruled out, but there is no evidence of one, and the decision rule
answers the question that was asked. Where Sonnet pulls ahead needs harder tasks, which would
be a new, exploratory experiment.

### Spend

| Step                     | Runs | Spent  | Planning figure |
| ------------------------ | ---- | ------ | --------------- |
| Smoke test               | 2    | $0.049 | $0.28           |
| Pilot                    | 60   | $0.132 | $0.81           |
| E0, E1, E2               | 180  | $0.396 | $2.43           |
| E3                       | 60   | $0.958 | $8.51           |
| **All paid runs so far** | 302  | $1.535 | $12.03          |

Prompt caching is why: Hermes caches its system prompt and tools, so nearly all input is read
at a tenth of the price (a twentieth on Sonnet). [COSTS.md](COSTS.md#measured) has the token
counts.
