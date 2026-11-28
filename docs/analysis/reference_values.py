"""Reference values for packages/stats/src/index.spec.ts, computed independently with SciPy.

Run: uv run --no-project --with scipy --with numpy python docs/analysis/reference_values.py
"""

import json

import numpy as np
from scipy import stats

CASES = {
    "mixed8": [0.1, 0.3, -0.2, 0.5, 0.0, 0.4, 0.2, 0.1],
    "null10": [0.0, 0.333333, -0.333333, 0.0, 0.0, 0.666667, -0.333333, 0.0, 0.333333, -0.333333],
    "negative7": [-0.5, -0.333333, -0.666667, 0.0, -0.333333, -1.0, -0.166667],
}


def paired(differences: list[float]) -> dict[str, object]:
    d = np.array(differences)
    n = len(d)
    mean = d.mean()
    se = d.std(ddof=1) / np.sqrt(n)
    df = n - 1
    margin = stats.t.ppf(0.975, df) * se
    return {
        "mean": mean,
        "sd": d.std(ddof=1),
        "p": 2 * stats.t.sf(abs(mean / se), df),
        "ci": [mean - margin, mean + margin],
        "mde": (stats.t.ppf(0.975, df) + stats.t.ppf(0.8, df)) * se,
    }


if __name__ == "__main__":
    out: dict[str, object] = {name: paired(values) for name, values in CASES.items()}
    arm = np.array([1.0, 0.666667, 0.0, 0.333333, 1.0, 1.0, 0.666667, 0.0])
    margin = stats.t.ppf(0.975, len(arm) - 1) * arm.std(ddof=1) / np.sqrt(len(arm))
    out["arm8"] = {"mean": arm.mean(), "ci": [max(0, arm.mean() - margin), min(1, arm.mean() + margin)]}
    print(json.dumps(out, indent=1, default=float))
