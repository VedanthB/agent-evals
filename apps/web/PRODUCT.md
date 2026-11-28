# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two audiences, served equally:

- **Agent engineers**: people on a team that builds agents on Hermes Agent. They change a model, add a skill, turn on memory or change the tools, and need to know whether the agent got better, got worse or stayed the same. They read confidence intervals fluently and want density and precision.
- **Evaluators of the work**: reviewers exploring the platform, often for the first time and without context. They need every number to be explainable: what it means and why it is trustworthy, one hover or click away, without slowing the engineers down.

## Product Purpose

Agent Evals runs the same tasks several times under two agent configurations, scores every run automatically, and reports whether the candidate is better, worse or indistinguishable from the baseline, with the uncertainty stated. Any number in a report can be traced to the run behind it: what the agent did step by step, which checks passed or failed, and why. Success: an engineer can decide whether to ship a config change, and defend that decision, from one report.

## Positioning

The verdict is honest about uncertainty. Results are compared per task, with trials grouped, an interval and a detectable-effect size shown, so "no detectable difference" is a first-class answer rather than a failure. Every claim is one click from its evidence: the trace, the check, the file.

## Operating Context

- Used on a laptop or tablet, often next to an editor and a terminal.
- Typical session: launch an experiment (minutes to an hour of runs), watch it fill in, read the verdict, then drill into surprising tasks and failed runs.
- Agent configurations and tasks are YAML files in a repository; the UI reads them and can create new configs.
- Model spend is real money; launching shows the estimated cost and asks for confirmation.

## Capabilities and Constraints

- Screens: experiments list, new-experiment form with estimate, experiment report, run inspector, configs list with create and duplicate, read-only suites and tasks.
- Light and dark themes; the app follows the system setting until the reader picks one. Laptop and tablet widths; phone layouts are out of scope.
- Data arrives from a JSON API, refreshed by polling while an experiment runs.
- Stack: Vue 3, Vite, TypeScript, Tailwind CSS v4, Reka UI primitives.
- Terms used consistently: experiment, baseline, candidate, config, suite, task, trial, run, check, verdict, pass rate, interval.

## Brand Commitments

- Name: **Agent Evals**. No HighLevel or Nous Research branding anywhere.
- Voice: precise, plain, unhurried. Verdicts are one sentence a non-specialist can follow.
- Standing visual preference, confirmed by the owner: a conventional, professional product UI at the craft level of HighLevel's own app and the leading agent-eval platforms (Braintrust, LangSmith, Langfuse), built with shadcn-vue and Tailwind. Convention is the commitment; quality lives in the details.
- Anti-goals, confirmed by the owner:
  - a generic SaaS dashboard look: card grids, gradient stat tiles, decorative charts;
  - hiding uncertainty: big green numbers or win badges that overstate a result;
  - unexplained density: numbers without a sentence that says what they mean;
  - a playful tone: emoji, mascots, jokes or bright consumer styling.

## Evidence on Hand

- Real data comes from experiments the platform runs: offline mock-agent runs now, and real model runs after the owner approves spend.
- Sample suites live in `suites/`, configs in `configs/`, the playbook skill in `library/skills/`.
- No customers, testimonials or benchmarks exist. None may be invented.

## Product Principles

1. **Uncertainty first.** Every comparison shows its interval and what the data cannot rule out, next to the point estimate.
2. **One click to evidence.** Any aggregate links to the runs behind it, and any run shows why it passed or failed.
3. **Explain in place.** A sentence or tooltip says what each number means, without leaving the screen.
4. **Cost is a first-class metric.** Quality is never shown without what it cost.
5. **Plain over clever.** Familiar controls, consistent terms, no decoration that carries no information.

## Accessibility & Inclusion

WCAG 2.2 AA contrast. Pass and fail are never shown by colour alone. The main flow (launch, report, inspect a run) works by keyboard.
