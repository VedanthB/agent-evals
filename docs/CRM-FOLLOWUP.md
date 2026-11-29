# CRM operations model comparison

This follow-up asks when the more expensive model earns its cost on day-to-day agency work.
E3 established a cost gap on the original suite. Both models passed every attempt there.
The new suite covers four CRM workflows with a wider range of operational constraints.
[Original evidence](EXPERIMENT.md#e3-is-sonnet-worth-it)

The paid pilot and final comparison are planned. The repository includes the task fixtures and offline grader checks.

## Bars

The decision is whether to move general CRM operations from Haiku 5.5 to Sonnet 5.5.

- **Pilot execution.** All eight planned attempts reach a judged outcome. Inspect the
  scorer's evidence and compare the two setups' results on each task.
- **Pilot difficulty.** The four pilot tasks yield at least one pass and one fail across
  the two sides. Stop for a ceiling, floor or grading problem before asking to run the
  final suite. Four pilot tasks check the protocol and spend. They do not establish an effect size.
- **Primary quality metric.** Report the candidate-minus-baseline pass-rate change with
  a two-sided 95% interval. Average the three trials within each task, then give each of
  the 40 paired tasks equal weight. A gain of 15 percentage points is the threshold for a
  broadly useful improvement on this suite.
- **Cost decision.** Use the E3 working value of $2 for one additional successful run.
  Compare the interval for the pass-rate gain with the observed incremental model cost
  per attempt divided by $2. A broad upgrade needs an observed gain of at least 15 points
  and an interval whose lower end clears break-even. If the upper end is below break-even,
  retain Haiku. Report all other outcomes as inconclusive for a broad rollout.
- **Secondary metrics.** Report cost per run, cost per successful run, median duration and
  pass-rate differences in each workflow family. Ten tasks per family support descriptive
  comparisons. Record and investigate errors, then show the sensitivity that counts them as failures.

## Arms

- `claude-haiku-5-5` (`haiku-baseline`) is the baseline. The app forecasts $0.0135 per attempt.
- `claude-sonnet-5-5` (`sonnet-baseline`) is the candidate. The app forecasts $0.27 per attempt.

Both use Anthropic directly through the same pinned Hermes version, the same tools and
turn limit, no extra skills, and memory off. Both use their lowest available reasoning
setting. The underlying providers implement those settings differently. Those defaults are
part of the practical model setup comparison. [Rates and estimates](COSTS.md#planning-figures)

## Comparison

Both arms use the same Hermes tool configuration to compare practical model tiers.

The same versioned prompt, data, timeout and grader go to both setups for each task.
The pilot uses one task per workflow and one attempt per side. The final comparison uses
10 distinct tasks per workflow and three attempts per side for 40 paired tasks and 240 runs.

The four equally weighted families are contact cleanup, cross-file reconciliation,
scheduling and pipeline reporting. The families describe this task suite. Production traffic
could have a different mix. At the app's planning spread of 0.35, 40 tasks give about 80%
power to detect a 16-point shift. The pilot cost and observed spread are reported separately.

## Decoys

Each of the 44 pilot and final tasks includes one valid-shaped but incorrect output in
`decoy/result.json`. These represent mistakes such as wrong precedence, missing exceptions,
incorrect time windows, double counting or invalid allocations. Decoys live outside the
workspace fixture tree. Offline tests require all references to pass, all untouched
workspaces to fail, and all decoys to fail the output check while leaving the inputs intact.

## Stop rules

- The pilot has a proposed $2 scheduler budget, with one worker slot. The app forecast is
  $1.134 for eight attempts. The worker admits attempts against its estimates. Actual usage
  for a running attempt can differ from those estimates.
- The final comparison runs only after review of the pilot and agreement on its budget.
  The original app forecast for 240 attempts is $34.02. The paid pilot supplies a separate
  observed-cost projection. Budget approval and the exact cap are recorded before launch.
- End the stage on budget exhaustion, an unresolved provider or infrastructure error, or
  a failed pilot bar. Preserve partial records and spend. Label a stopped comparison
  exploratory and never infer a complete result from partial rounds.
- Do not tune prompts, graders, arm settings, thresholds or sample selection based on final results.

## Held-out exposure

The main suite is `suites/crm-operations/` and the separate pilot is
`suites/crm-operations-pilot/`. The input data is fictional. No paid run has seen the
40 final tasks at registration. The local reference and decoy checks call no model.
The offline Hermes pipeline dry run uses the pilot only.
The freeze is the local Git revision containing the task files and this protocol.

## Blinding

Only each task's prompt and `fixtures/` files reach Hermes. Each task runs in a fresh
workspace. Reference answers, decoys, arm labels and spend stay in the harness. The grader
compares structured output with the frozen result and has no model identity or cost input.
Files use operational names such as `invoices.json` or `desk-hours.json`.

## Run and record

1. Verify the sample-suite checks and use the keyless stack to run the pilot fixtures
   through both offline mock setups.
2. Keep the pilot and final launches separate. Use the app's estimate endpoint before each
   launch. Archive the raw experiment export, report, actual token-priced spend and any
   infrastructure failures. The platform's cost calculation and the provider invoice are
   separate records.
3. After an approved final run, write up the paired result after reviewing completion,
   family coverage, representative errors and cost accounting.
