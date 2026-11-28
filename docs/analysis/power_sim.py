"""Power simulation for the experiment design in docs/DESIGN.md §8 and §12.

Run: uv run --no-project --with scipy --with numpy python docs/analysis/power_sim.py

Each task has a true pass probability per arm. Trials are Bernoulli draws.
Per-task means are paired across arms; d_i = mean_B - mean_A.
Decision rules compared:
  t     : paired t-test on d_i (equivalently, t-CI excludes 0)
  perm  : sign-flip permutation test on d_i (exact if n <= 16, else Monte Carlo)
  both  : t-CI excludes 0 AND permutation p < alpha
"""

import itertools
import sys

import numpy as np
from scipy import stats

rng = np.random.default_rng(20261128)


def perm_p(d: np.ndarray, flips: np.ndarray) -> float:
    observed = abs(d.mean())
    sims = np.abs((flips * d).mean(axis=1))
    return float((sims >= observed - 1e-12).mean())


def flip_matrix(n: int) -> np.ndarray:
    if n <= 16:
        return np.array(list(itertools.product([-1.0, 1.0], repeat=n)))
    return rng.choice([-1.0, 1.0], size=(20000, n))


def simulate(n_tasks: int, k: int, n_targeted: int, base: float, cand: float, alphas, sims=1500, aa=False):
    flips = flip_matrix(n_tasks)
    hits = {(rule, a): 0 for rule in ("t", "perm", "both") for a in alphas}
    for _ in range(sims):
        neutral_p = rng.uniform(0.2, 0.9, size=n_tasks - n_targeted)
        pa = np.concatenate([np.full(n_targeted, base), neutral_p])
        pb = pa.copy() if aa else np.concatenate([np.full(n_targeted, cand), neutral_p])
        ma = rng.binomial(k, pa) / k
        mb = rng.binomial(k, pb) / k
        d = mb - ma
        sd = d.std(ddof=1)
        if sd == 0:
            t_p = 0.0 if d.mean() != 0 else 1.0
        else:
            t_p = 2 * stats.t.sf(abs(d.mean()) / (sd / np.sqrt(n_tasks)), n_tasks - 1)
        p_perm = perm_p(d, flips)
        for a in alphas:
            t_ok = t_p < a and d.mean() > 0
            p_ok = p_perm < a and d.mean() > 0
            hits[("t", a)] += t_ok
            hits[("perm", a)] += p_ok
            hits[("both", a)] += t_ok and p_ok
    return {key: v / sims for key, v in hits.items()}


alphas = (0.05, 0.05 / 3)
designs = [
    ("15 tasks x 5 trials, 5 targeted 5%->85%", 15, 5, 5, 0.05, 0.85),
    ("24 tasks x 3 trials, 12 targeted 5%->85%", 24, 3, 12, 0.05, 0.85),
    ("24 tasks x 3 trials, 8 targeted 5%->85%", 24, 3, 8, 0.05, 0.85),
    ("24 tasks x 3 trials, 8 targeted 40%->70% (realistic, uncertain)", 24, 3, 8, 0.40, 0.70),
]
for name, n, k, m, b, c in designs:
    r = simulate(n, k, m, b, c, alphas)
    print(name)
    for a in alphas:
        print(f"  alpha={a:.4f}  t={r[('t', a)]:.2f}  perm={r[('perm', a)]:.2f}  both={r[('both', a)]:.2f}")
    sys.stdout.flush()

for n, k in ((15, 5), (24, 3)):
    r = simulate(n, k, 0, 0, 0, alphas, sims=2000, aa=True)
    print(f"A/A {n} tasks x {k} trials, one-sided 'Better' rate:")
    for a in alphas:
        print(f"  alpha={a:.4f}  t={r[('t', a)]:.3f}  perm={r[('perm', a)]:.3f}  both={r[('both', a)]:.3f}")
