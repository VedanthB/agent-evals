# Experiments: pre-registration

**Status: draft, written before any paid run.** Nothing below has been run on a real model yet.
Before the full runs, the open decisions at the end are settled, this file is frozen, and the
task content hashes are committed. Results are added under [Results](#results) afterwards, with
nothing above that heading changed.

## What is being tested

|     | Question                              | Baseline         | Candidate         | Suite                    | Expected                 |
| --- | ------------------------------------- | ---------------- | ----------------- | ------------------------ | ------------------------ |
| E0  | Does the platform invent differences? | `haiku-baseline` | an identical copy | agency-core              | No detectable difference |
| E1  | Does adding the playbook skill help?  | `haiku-baseline` | `haiku-playbook`  | agency-skills            | Better                   |
| E2  | Does turning on memory help?          | `haiku-baseline` | `haiku-memory`    | agency-memory            | Better, by less than E1  |
| E3  | Is Sonnet worth its cost over Haiku?  | `haiku-baseline` | `sonnet-baseline` | agency-core (see sizing) | Not stated in advance    |

- **E0 is the calibration.** Both arms run the same config. If it reports "better" or "worse",
  the platform or its noise model is wrong, and nothing else is reported until that is found.
- **E1 and E2 are positive controls.** By construction the candidate has information the
  baseline lacks, so they show the platform detects a real effect and explains it run by run.
  They are reported as controls, not findings. What is uncertain, and measured, is whether the
  agent loads the skill without being told to (skill uptake), and whether it applies the
  current fact when memory also holds stale and look-alike entries.
- **E3 is the headline.** The outcome is not known in advance.

All configs use the same toolsets (`terminal`, `file`, `todo`, `skills`), reasoning off, and a
20-turn limit. Haiku is `anthropic/claude-haiku-5.5`, Sonnet is `anthropic/claude-sonnet-5.5`,
both through OpenRouter. Hermes is v0.23.4 (commit `8fc0374`), pinned by image digest.

## Analysis, fixed now

- **Unit of analysis: the task.** Each task's pass rate is the share of its trials that passed.
  Runs of one task are not independent, so they are never pooled as if they were.
- **Primary metric: pass rate**, compared task by task: a paired t-test on the per-task
  differences (candidate minus baseline), with a 95% interval.
- **Verdict:** the interval above zero is "better", below zero is "worse", and containing zero
  is "no detectable difference". The report also states the smallest difference the
  experiment could detect 80% of the time.
- **Errored runs** (provider or platform failures, not the agent's) are left out of pass rates
  and retried up to three times. The report repeats the comparison counting them as failures;
  if that changes the verdict, the write-up says so.
- **Secondary metrics,** reported but not used for the verdict: mean score (partial credit),
  pass^k (every trial of a task passed), cost per run, cost per passed task, duration, model
  calls and tool calls. For E1, skill uptake; for E2, which memory facts the trace used.

## Design

- **Trials:** 3 per task for E0 to E2.
- **E3 size** depends only on cost, fixed before any E3 result exists. After the first real
  runs measure cost per run, E3 uses the largest task set (agency-core, then core plus skills,
  then all three suites) that fits under $20, minus what has been spent, minus a $2 reserve. If
  even agency-core does not fit with Sonnet, a cheaper strong model replaces it, chosen by price
  before running and recorded here.
- **Pilot:** one trial per task on the Haiku configs, plus a five-task Sonnet smoke run. Pilot
  runs are excluded from the analysis. After the pilot, the only changes allowed are fixing
  broken checks, fixing tasks that fail for infrastructure reasons, and reworking tasks every
  config passes or every config fails. These rules ignore which config did better, and each
  change is logged below. Removing ceiling and floor tasks inflates effects slightly; the
  write-up says so.

## Planned spend

At the planning figures in [COSTS.md](COSTS.md): about $0.0135 per Haiku run and $0.27 per
Sonnet run (120k input and 3k output tokens, no cache savings).

| Step                                           | Runs                 | Estimate   |
| ---------------------------------------------- | -------------------- | ---------- |
| Pilot (Haiku, 1 trial)                         | about 50             | $0.68      |
| Sonnet smoke run                               | 5                    | $1.35      |
| E0, E1, E2 (10 tasks × 3 trials × 2 arms each) | 180                  | $2.43      |
| E3, option A: agency-core, 10 tasks × 3 trials | 30 Haiku + 30 Sonnet | $8.51      |
| **Total with option A**                        |                      | **$12.97** |

The cap for everything is $20. Each experiment also gets its own budget in the app, and the
worker starts no run once the next one would pass it.

## Power

Detectable difference at 80% power, with the planning spread of 0.35 in per-task differences:

| Tasks | Detectable pass-rate difference |
| ----- | ------------------------------- |
| 6     | about 50 points                 |
| 10    | about 35 points                 |
| 20    | about 23 points                 |

So with 10 tasks, E3 can only detect a large difference. A "no detectable difference" verdict
there means "no difference of 35 points or more", not "no difference", and the report says so.

## Decisions needed before the pilot

These are the owner's calls. The defaults are what DESIGN.md §12 specifies.

1. **E3 size.** Option A (default): agency-core as it is, 10 tasks × 3 trials, about $8.51,
   detects about 35 points. Option B: write 10 more agency-core tasks and run 20 tasks × 2
   trials, about $11.34, detects about 23 points. B buys real power for E3, but the new tasks
   need fixtures, checks, solutions and self-tests first.
2. **E3 decision rule.** Proposed: recommend Sonnet only if pass rate is better (the interval
   is above zero) and cost per passed task rises by less than a stated factor. The factor is a
   product decision; without one, E3 reports the trade-off and makes no recommendation.
3. **The E3 candidate model.** Sonnet 5.5 by default. A cheaper strong model is used only if
   the sizing rule says Sonnet does not fit.

## Change log

None yet.

## Results

Not run yet.
