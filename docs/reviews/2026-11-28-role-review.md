# Role-based review, 2026-11-28

Four reviews ran in parallel, each as a separate AI agent session in one role, given the brief,
the hiring team's questionnaire themes and the code or screenshots, but not my conclusions.
Each scored the work against its own rubric and ranked what would raise the score most. Every
finding was checked against the code before anything changed. The scores are a structured way
to find weaknesses, not outside validation.

| Role                                   | First pass | After the fixes |
| -------------------------------------- | ---------- | --------------- |
| Hiring panel (engineering and product) | 68         | _pending_       |
| Staff engineer (NestJS, Vue, Postgres) | 75         | _pending_       |
| Evaluation science                     | 70         | _pending_       |
| Product design                         | 77         | _pending_       |

## What each role found, and what changed

### Hiring panel

The five capabilities scored 9/10; the deliverables pulled the score down: the real experiment
and the video don't exist yet, costs are planning figures, and several docs claimed things the
code doesn't do.

- **Claims fixed:** the sandbox test (it isn't automated; now said so, and listed as a limit),
  bundled results (they load once the real runs exist), "retried up to three times" (three
  attempts, two retries), a power figure quoted from a 24-task simulation for 10-task suites,
  the concurrency default, an OpenAPI box in the diagram, a "fewer than 2 trials" rule that
  wasn't implemented, and two nightly cost figures that disagreed.
- **Ownership:** the docs now read in the first person, and machine-specific notes are gone. The
  README gained screenshots, a ten-minute tour and a "How I built this" section on the AI-first
  workflow; DESIGN.md gained a one-screen summary.
- **Still open:** the paid experiments, the video, and a clean-clone run of the single command
  with real Hermes. These need an OpenRouter key and a calm machine, not code.

### Staff engineer

- **Fixed:**
  - setup failures now requeue the run with their reason instead of letting the lease lapse;
  - every attempt has a hard deadline: past the agent's and the checks' own limits, it releases
    its lease and kills the slot's processes, so a hung check can't pin a run forever;
  - the migration lock runs on one connection;
  - claims lock the experiment row, so two workers can't both overshoot the budget;
  - an experiment whose config names a missing skill is refused up front;
  - cancel is a single conditional update;
  - skill uptake matches names exactly;
  - the endpoints polled every two seconds no longer load the experiment snapshot (hundreds of
    kilobytes each);
  - the database password can be set in `.env`.
- **Tests added:** spend charged on release, requeue and a lost lease; the snapshot task
  endpoint; cancelling a finished experiment; cost per passed run.
- **Still open, in LIMITS.md:** agents can reach the database from the worker container (only a
  password mitigates it today), shutdowns count toward the retry limit, money is stored as
  floats.

### Evaluation science

- **Fixed:**
  - a "same within ±10 points" verdict: "no detectable difference" could never say the configs
    performed the same, which the brief asks for;
  - a running experiment's result is labelled "so far" everywhere, against optional stopping;
  - the zero-spread case uses the exact sign test instead of p = 0;
  - cost per passed run is computed, and the pre-registration states an E3 rule that weighs
    the pass-rate gain against the extra cost, with an explicit value per passed task;
  - the paid configs pin the Anthropic upstream; which arm runs first in each pair is hashed
    from the ids, not always the baseline;
  - the memory reply check fails a reply that hedges with a superseded fact;
  - the pre-registration freezes E3's suite against pilot-driven rework, removes the
    skills and memory suites from E3's expansion path, adds stopping rules and replaces the
    single A/A verdict with a re-split check.
- **Still open:** the planning estimate assumes three trials' noise; temperature and the
  serving provider aren't recorded per call; the A/A re-split script is written before E0 runs.

### Product design

- **Fixed:**
  - the detectable-difference numbers are labelled by source (planning or observed), and the
    A/A chart draws its rough bound instead of looking falsely precise;
  - the overview's forest plot is wider, with solid intervals, an unbroken zero line, an axis
    label and the interval in numbers;
  - arms carry their names in the report header, and every list puts the baseline first;
  - per-task changes read "+1 of 3", uncoloured, instead of a green "+33 pts";
  - a failed run says why at the top;
  - the Runs table no longer clips; the header no longer shifts between pages;
  - neutral status chips are outlined, so they show on the grey canvas;
  - the verdict card's stats sit on a grid; CSV and JSON files no longer wrap mid-value;
  - smaller copy and consistency fixes.
- **Still open:** search on the Tasks page, and the start button repeated in the estimate panel.
