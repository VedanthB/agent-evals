"""A/A re-split check for E0 (docs/EXPERIMENT.md), written before E0 runs.

E0 runs one config against itself, so any verdict other than "same" or "no difference" is a
false alarm. One A/A verdict is a single draw, though, and proves little. This script pools
each task's judged runs from both arms, deals them into two random halves of equal size
2,000 times, and applies the platform's own verdict rule to every split: a paired t-test on
the per-task pass-rate differences, a 95% interval, "same" within ±10 points, and the
zero-spread rules of `comparePaired` in packages/stats/src/index.ts. The pre-registered bar:
"better" and "worse" together in about 5% of splits or fewer.

Run: uv run --no-project --with scipy --with numpy python docs/analysis/aa_resplit.py EXPORT.json
where EXPORT.json is GET /api/experiments/<E0 id>/export.
"""

import json
import sys
from collections import Counter

import numpy as np
from scipy import stats

SPLITS = 2000
ALPHA = 0.05
EQUIVALENCE_MARGIN = 0.10  # EQUIVALENCE_MARGIN in packages/contracts/src/experiments.ts
MIN_TASKS_FOR_VERDICT = 6  # below this the platform reports insufficient_data

rng = np.random.default_rng(20261128)


def verdict(differences: np.ndarray) -> str:
    """The platform's verdict for per-task differences (candidate minus baseline)."""
    n = len(differences)
    if n < MIN_TASKS_FOR_VERDICT:
        return "insufficient_data"
    mean = differences.mean()
    sd = differences.std(ddof=1)
    if sd == 0:
        return "no_difference" if mean == 0 else ("better" if mean > 0 else "worse")
    half_width = stats.t.ppf(1 - ALPHA / 2, n - 1) * sd / np.sqrt(n)
    low, high = mean - half_width, mean + half_width
    if low > 0:
        return "better"
    if high < 0:
        return "worse"
    if low >= -EQUIVALENCE_MARGIN and high <= EQUIVALENCE_MARGIN:
        return "equivalent"
    return "no_difference"


def judged_outcomes(bundle: dict) -> dict[str, dict[str, list[int]]]:
    """Per task, per arm: 1 for each passed run and 0 for each failed one. Errored and
    cancelled runs are not judged, as in the report."""
    tasks: dict[str, dict[str, list[int]]] = {}
    for run in bundle["runs"]:
        if run["status"] != "finished" or run["outcome"] not in ("passed", "failed"):
            continue
        arms = tasks.setdefault(run["taskId"], {"baseline": [], "candidate": []})
        arms[run["arm"]].append(1 if run["outcome"] == "passed" else 0)
    return tasks


def main(path: str) -> None:
    with open(path, encoding="utf-8") as file:
        bundle = json.load(file)
    experiment = bundle["experiment"]
    if experiment["baselineConfigId"] != experiment["candidateConfigId"]:
        sys.exit("not an A/A experiment: the two arms use different configs")
    tasks = judged_outcomes(bundle)
    paired = {task: arms for task, arms in tasks.items() if arms["baseline"] and arms["candidate"]}

    observed = np.array([np.mean(a["candidate"]) - np.mean(a["baseline"]) for a in paired.values()])
    print(f"{experiment['name']}: {len(paired)} paired tasks")
    print(f"observed verdict: {verdict(observed)} (mean difference {observed.mean() * 100:+.1f} points)")

    counts: Counter[str] = Counter()
    for _ in range(SPLITS):
        differences = []
        for arms in paired.values():
            pool = np.array(arms["baseline"] + arms["candidate"])
            rng.shuffle(pool)
            half = len(pool) // 2
            differences.append(pool[half:].mean() - pool[:half].mean())
        counts[verdict(np.array(differences))] += 1

    print(f"\nverdicts over {SPLITS} random re-splits:")
    for name in ("better", "worse", "equivalent", "no_difference", "insufficient_data"):
        print(f"  {name:<18} {counts[name] / SPLITS:6.1%}")
    false_alarms = (counts["better"] + counts["worse"]) / SPLITS
    print(f"\nbetter or worse: {false_alarms:.1%} (pre-registered bar: about 5% or fewer)")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
