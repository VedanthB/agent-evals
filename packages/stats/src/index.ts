/**
 * Statistics for comparing two agent configurations (DESIGN.md §8).
 *
 * The unit of analysis is the task: trials of the same task are averaged first, because
 * they are correlated, and every interval and test below works on per-task values. Both
 * configurations ran the same tasks, so the comparison is paired.
 */
import tCdf from '@stdlib/stats-base-dists-t-cdf';
import tQuantile from '@stdlib/stats-base-dists-t-quantile';

/** Fewest paired tasks for which the report gives a verdict at all. */
export const MIN_TASKS_FOR_VERDICT = 6;

export type Verdict = 'better' | 'worse' | 'equivalent' | 'no_difference' | 'insufficient_data';

export interface Interval {
  low: number;
  high: number;
}

export interface ArmSummary {
  /** Number of tasks with at least one completed trial. */
  n: number;
  mean: number;
  /** 95% t-interval over task means, clipped to [0, 1]. */
  ci: Interval | null;
}

export interface TaskPair {
  taskId: string;
  baseline: number;
  candidate: number;
}

export interface Comparison {
  n: number;
  /** Mean of candidate minus baseline, as a fraction (0.2 = 20 points). */
  meanDifference: number;
  sdDifference: number | null;
  ci: Interval | null;
  pValue: number | null;
  verdict: Verdict;
  /** Why the verdict is what it is, in one sentence. */
  reason: string;
  /** Smallest difference this experiment detects 80% of the time, from the observed spread. */
  minimumDetectableEffect: number | null;
  improved: string[];
  regressed: string[];
  unchanged: string[];
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Sample standard deviation (n − 1). */
function standardDeviation(values: number[]): number {
  const average = mean(values);
  return Math.sqrt(
    values.reduce((sum, value) => sum + (value - average) ** 2, 0) / (values.length - 1),
  );
}

const clip01 = (value: number) => Math.min(1, Math.max(0, value));

/** Mean of per-task values with a 95% t-interval, clipped to [0, 1]. */
export function summarizeArm(taskMeans: number[], confidence = 0.95): ArmSummary {
  const n = taskMeans.length;
  if (n === 0) return { n, mean: Number.NaN, ci: null };
  const average = mean(taskMeans);
  if (n < 2) return { n, mean: average, ci: null };
  const margin =
    tQuantile(1 - (1 - confidence) / 2, n - 1) * (standardDeviation(taskMeans) / Math.sqrt(n));
  return {
    n,
    mean: average,
    ci: { low: clip01(average - margin), high: clip01(average + margin) },
  };
}

/** Smallest effect detected with the given power by a two-sided paired t-test on n tasks. */
export function minimumDetectableEffect(
  sd: number,
  n: number,
  alpha = 0.05,
  power = 0.8,
): number | null {
  if (n < 2) return null;
  const df = n - 1;
  return (tQuantile(1 - alpha / 2, df) + tQuantile(power, df)) * (sd / Math.sqrt(n));
}

/** Fewest tasks needed to detect `effect` with the given spread; null if over `cap`. */
export function tasksNeeded(
  sd: number,
  effect: number,
  alpha = 0.05,
  power = 0.8,
  cap = 1000,
): number | null {
  if (effect <= 0) return null;
  if (sd === 0) return MIN_TASKS_FOR_VERDICT;
  for (let n = 2; n <= cap; n += 1) {
    const detectable = minimumDetectableEffect(sd, n, alpha, power);
    if (detectable !== null && detectable <= effect) return Math.max(n, MIN_TASKS_FOR_VERDICT);
  }
  return null;
}

/**
 * Paired comparison over tasks. The verdict comes from the 95% interval (equivalently the
 * two-sided paired t-test at 5%), so the interval and the verdict can never disagree.
 *
 * With an `equivalenceMargin`, an interval that includes zero but lies wholly within
 * ±margin gives `equivalent`: the data rules out any difference that matters, so the configs
 * performed the same. Using the 95% interval (rather than TOST's 90%) keeps that call
 * conservative and consistent with the interval the report draws.
 */
export function comparePaired(
  pairs: TaskPair[],
  alpha = 0.05,
  equivalenceMargin: number | null = null,
): Comparison {
  const n = pairs.length;
  const differences = pairs.map((pair) => pair.candidate - pair.baseline);
  const improved = pairs.filter((_, i) => differences[i]! > 0).map((pair) => pair.taskId);
  const regressed = pairs.filter((_, i) => differences[i]! < 0).map((pair) => pair.taskId);
  const unchanged = pairs.filter((_, i) => differences[i] === 0).map((pair) => pair.taskId);
  const base = { n, improved, regressed, unchanged };

  if (n < 2) {
    return {
      ...base,
      meanDifference: n === 1 ? differences[0]! : Number.NaN,
      sdDifference: null,
      ci: null,
      pValue: null,
      verdict: 'insufficient_data',
      reason: `Only ${n} paired task(s); at least ${MIN_TASKS_FOR_VERDICT} are needed for a verdict.`,
      minimumDetectableEffect: null,
    };
  }

  const meanDifference = mean(differences);
  const sd = standardDeviation(differences);
  const df = n - 1;
  let ci: Interval;
  let pValue: number;
  if (sd === 0) {
    // Every task moved by exactly the same amount: no spread for a t-test. The exact sign
    // test still applies: n differences all on one side has probability 2 × 0.5^n under no
    // effect.
    ci = { low: meanDifference, high: meanDifference };
    pValue = meanDifference === 0 ? 1 : Math.min(1, 2 * 0.5 ** n);
  } else {
    const se = sd / Math.sqrt(n);
    const margin = tQuantile(1 - alpha / 2, df) * se;
    ci = { low: meanDifference - margin, high: meanDifference + margin };
    const t = meanDifference / se;
    pValue = 2 * (1 - tCdf(Math.abs(t), df));
  }
  const detectable = minimumDetectableEffect(sd, n, alpha);

  let verdict: Verdict;
  let reason: string;
  if (n < MIN_TASKS_FOR_VERDICT) {
    verdict = 'insufficient_data';
    reason = `Only ${n} paired tasks; at least ${MIN_TASKS_FOR_VERDICT} are needed for a verdict.`;
  } else if (sd === 0 && meanDifference !== 0) {
    verdict = meanDifference > 0 ? 'better' : 'worse';
    reason = `Every task moved by exactly ${(meanDifference * 100).toFixed(1)} points.`;
  } else if (sd === 0) {
    verdict = 'no_difference';
    reason =
      'Every task scored the same under both configs; with no spread there is no interval to bound the difference.';
  } else if (ci.low > 0) {
    verdict = 'better';
    reason = 'The whole 95% interval is above zero.';
  } else if (ci.high < 0) {
    verdict = 'worse';
    reason = 'The whole 95% interval is below zero.';
  } else if (
    equivalenceMargin !== null &&
    ci.low >= -equivalenceMargin &&
    ci.high <= equivalenceMargin
  ) {
    verdict = 'equivalent';
    reason = `The whole 95% interval lies within ±${Math.round(equivalenceMargin * 100)} points, so any difference is too small to matter.`;
  } else {
    verdict = 'no_difference';
    reason = 'The 95% interval includes zero, so the data cannot tell the two apart.';
  }

  return {
    ...base,
    meanDifference,
    sdDifference: sd,
    ci,
    pValue,
    verdict,
    reason,
    minimumDetectableEffect: detectable,
  };
}

/** Binomial coefficient, exact for the small sizes used here. */
function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 1; i <= k; i += 1) result = (result * (n - k + i)) / i;
  return result;
}

/**
 * Unbiased estimate of the chance that k independent trials of a task all pass, from
 * `passes` passes in `trials` completed trials: C(passes, k) / C(trials, k). Null when
 * fewer than k trials completed.
 */
export function passAllK(passes: number, trials: number, k: number): number | null {
  if (trials < k || k < 1) return null;
  return choose(passes, k) / choose(trials, k);
}

/** Linear-interpolated quantile of a sample (q in [0, 1]); null for an empty sample. */
export function quantile(values: number[], q: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return sorted[lower]! + (sorted[upper]! - sorted[lower]!) * (position - lower);
}
