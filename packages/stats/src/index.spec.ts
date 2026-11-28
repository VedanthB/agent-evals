/**
 * Reference values were computed independently with SciPy 1.x (`scipy.stats.t`) on the
 * same inputs; see docs/analysis/ for the script.
 */
import { describe, expect, it } from 'vitest';
import {
  comparePaired,
  minimumDetectableEffect,
  passAllK,
  quantile,
  summarizeArm,
  tasksNeeded,
  type TaskPair,
} from './index.js';

/** Builds pairs whose candidate − baseline differences are `differences`. */
function pairsFrom(differences: number[]): TaskPair[] {
  return differences.map((difference, i) => ({
    taskId: `t${i}`,
    baseline: 0.5,
    candidate: 0.5 + difference,
  }));
}

describe('comparePaired', () => {
  it('matches SciPy for a positive effect whose interval still includes zero', () => {
    const result = comparePaired(pairsFrom([0.1, 0.3, -0.2, 0.5, 0.0, 0.4, 0.2, 0.1]));
    expect(result.n).toBe(8);
    expect(result.meanDifference).toBeCloseTo(0.175, 10);
    expect(result.sdDifference).toBeCloseTo(0.2251983252919207, 10);
    expect(result.pValue).toBeCloseTo(0.06392412293886497, 8);
    expect(result.ci?.low).toBeCloseTo(-0.013270511460019035, 8);
    expect(result.ci?.high).toBeCloseTo(0.363270511460019, 8);
    expect(result.minimumDetectableEffect).toBeCloseTo(0.2596120615201014, 8);
    expect(result.verdict).toBe('no_difference');
    expect(result.improved).toHaveLength(6);
    expect(result.regressed).toEqual(['t2']);
    expect(result.unchanged).toEqual(['t4']);
  });

  it('reports "worse" when the whole interval is below zero', () => {
    const result = comparePaired(
      pairsFrom([-0.5, -0.333333, -0.666667, 0.0, -0.333333, -1.0, -0.166667]),
    );
    expect(result.pValue).toBeCloseTo(0.014107120651220785, 6);
    expect(result.ci?.low).toBeCloseTo(-0.7350128650212351, 6);
    expect(result.ci?.high).toBeCloseTo(-0.12212999212162201, 6);
    expect(result.verdict).toBe('worse');
  });

  it('reports no difference for noise around zero', () => {
    const result = comparePaired(
      pairsFrom([
        0.0, 0.333333, -0.333333, 0.0, 0.0, 0.666667, -0.333333, 0.0, 0.333333, -0.333333,
      ]),
    );
    expect(result.pValue).toBeCloseTo(0.7577395220998422, 6);
    expect(result.verdict).toBe('no_difference');
  });

  it('reports "better" when the whole interval is above zero', () => {
    const result = comparePaired(
      pairsFrom([0.5, 0.333333, 0.666667, 0.0, 0.333333, 1.0, 0.166667]),
    );
    expect(result.verdict).toBe('better');
    expect(result.ci!.low).toBeGreaterThan(0);
  });

  it('gives no verdict below six tasks, but still reports the estimate', () => {
    const result = comparePaired(pairsFrom([1, 1, 1, 1, 1]));
    expect(result.verdict).toBe('insufficient_data');
    expect(result.meanDifference).toBe(1);
  });

  it('handles a single task and an empty comparison', () => {
    expect(comparePaired(pairsFrom([0.4])).verdict).toBe('insufficient_data');
    const empty = comparePaired([]);
    expect(empty.verdict).toBe('insufficient_data');
    expect(Number.isNaN(empty.meanDifference)).toBe(true);
  });

  it('treats identical results on every task as no difference', () => {
    const result = comparePaired(pairsFrom([0, 0, 0, 0, 0, 0, 0]));
    expect(result.verdict).toBe('no_difference');
    expect(result.pValue).toBe(1);
    expect(result.ci).toEqual({ low: 0, high: 0 });
  });

  it('treats the same non-zero change on every task as an effect, with an exact sign-test p', () => {
    const result = comparePaired(pairsFrom([0.25, 0.25, 0.25, 0.25, 0.25, 0.25]));
    expect(result.verdict).toBe('better');
    expect(result.reason).toContain('25.0 points');
    expect(result.pValue).toBeCloseTo(2 * 0.5 ** 6, 12);
  });

  it('calls two configs the same only when the whole interval lies inside the margin', () => {
    // 12 tasks with small, tight differences: the 95% interval is about ±3 points.
    const small = [0.03, -0.02, 0.0, 0.01, -0.03, 0.02, 0.0, -0.01, 0.02, -0.02, 0.01, 0.0];
    const same = comparePaired(pairsFrom(small), 0.05, 0.1);
    expect(same.ci!.low).toBeGreaterThan(-0.1);
    expect(same.ci!.high).toBeLessThan(0.1);
    expect(same.verdict).toBe('equivalent');
    expect(same.reason).toContain('±10 points');
    // Without a margin the same data is only "no detectable difference".
    expect(comparePaired(pairsFrom(small)).verdict).toBe('no_difference');
    // A wide interval that includes zero stays inconclusive even with a margin.
    const noisy = [
      0.0, 0.333333, -0.333333, 0.0, 0.0, 0.666667, -0.333333, 0.0, 0.333333, -0.333333,
    ];
    expect(comparePaired(pairsFrom(noisy), 0.05, 0.1).verdict).toBe('no_difference');
  });

  it('keeps a real but small improvement as better, not the same', () => {
    const consistent = [0.05, 0.04, 0.06, 0.05, 0.05, 0.04, 0.06, 0.05];
    expect(comparePaired(pairsFrom(consistent), 0.05, 0.1).verdict).toBe('better');
  });
});

describe('summarizeArm', () => {
  it('matches SciPy and clips the interval to [0, 1]', () => {
    const result = summarizeArm([1.0, 0.666667, 0.0, 0.333333, 1.0, 1.0, 0.666667, 0.0]);
    expect(result.mean).toBeCloseTo(0.583333375, 8);
    expect(result.ci?.low).toBeCloseTo(0.22614621509952693, 6);
    expect(result.ci?.high).toBeCloseTo(0.9405205349004732, 6);
    const clipped = summarizeArm([1, 1, 1, 0.9]);
    expect(clipped.ci!.high).toBe(1);
  });

  it('has no interval for fewer than two tasks', () => {
    expect(summarizeArm([0.5]).ci).toBeNull();
    expect(summarizeArm([]).n).toBe(0);
  });
});

describe('planning helpers', () => {
  it('needs more tasks to detect smaller effects', () => {
    const forLarge = tasksNeeded(0.35, 0.3)!;
    const forSmall = tasksNeeded(0.35, 0.1)!;
    expect(forSmall).toBeGreaterThan(forLarge);
    expect(minimumDetectableEffect(0.35, forSmall)!).toBeLessThanOrEqual(0.1);
    expect(minimumDetectableEffect(0.35, forSmall - 1)!).toBeGreaterThan(0.1);
  });

  it('returns null where no answer exists', () => {
    expect(minimumDetectableEffect(0.3, 1)).toBeNull();
    expect(tasksNeeded(0.3, 0)).toBeNull();
  });
});

describe('passAllK', () => {
  it('is the unbiased all-trials-pass estimate', () => {
    expect(passAllK(3, 3, 3)).toBe(1);
    expect(passAllK(2, 3, 3)).toBe(0);
    expect(passAllK(2, 4, 2)).toBeCloseTo(1 / 6, 12);
    expect(passAllK(1, 2, 3)).toBeNull();
  });
});

describe('quantile', () => {
  it('interpolates between neighbours', () => {
    expect(quantile([4, 1, 3, 2], 0.5)).toBe(2.5);
    expect(quantile([10, 20, 30, 40, 50], 0.9)).toBe(46);
    expect(quantile([], 0.5)).toBeNull();
  });
});
