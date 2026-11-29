import { describe, expect, it } from 'vitest';
import { analysisRows, passRatePairs, type OutcomeRow } from './pairing.js';

const run = (taskId: string, arm: OutcomeRow['arm'], outcome: OutcomeRow['outcome']) => ({
  taskId,
  arm,
  outcome,
});

describe('passRatePairs', () => {
  it('pairs pass rates over judged runs and ignores errored and cancelled ones', () => {
    const pairs = passRatePairs([
      run('a', 'baseline', 'passed'),
      run('a', 'baseline', 'failed'),
      run('a', 'baseline', 'errored'),
      run('a', 'candidate', 'passed'),
      run('a', 'candidate', 'cancelled'),
    ]);
    expect(pairs).toEqual([{ taskId: 'a', baseline: 0.5, candidate: 1 }]);
  });

  it('leaves out tasks without judged runs in both arms', () => {
    const pairs = passRatePairs([
      run('a', 'baseline', 'passed'),
      run('b', 'baseline', 'passed'),
      run('b', 'candidate', 'errored'),
      run('c', 'candidate', 'failed'),
    ]);
    expect(pairs).toEqual([]);
  });

  it('returns pairs in the given task order', () => {
    const rows = [
      run('a', 'baseline', 'passed'),
      run('a', 'candidate', 'passed'),
      run('b', 'baseline', 'failed'),
      run('b', 'candidate', 'passed'),
    ];
    expect(passRatePairs(rows, ['b', 'a']).map((pair) => pair.taskId)).toEqual(['b', 'a']);
  });
});

describe('analysisRows', () => {
  it('keeps only complete trial rounds after an early stop', () => {
    const rows = [
      { ...run('a', 'baseline', 'passed'), trial: 1 },
      { ...run('a', 'candidate', 'passed'), trial: 1 },
      { ...run('b', 'baseline', 'failed'), trial: 1 },
      { ...run('b', 'candidate', 'errored'), trial: 1 },
      { ...run('a', 'baseline', 'failed'), trial: 2 },
      { ...run('a', 'candidate', 'passed'), trial: 2 },
      { ...run('b', 'baseline', 'passed'), trial: 2 },
      { ...run('b', 'candidate', 'cancelled'), trial: 2 },
    ];
    for (const status of ['stopped_budget', 'cancelled'] as const) {
      const selected = analysisRows(rows, status, 2);
      expect(selected).toEqual(rows.slice(0, 4));
      expect(passRatePairs(selected)).toEqual([{ taskId: 'a', baseline: 1, candidate: 1 }]);
    }
    expect(analysisRows(rows, 'completed', 2)).toBe(rows);
  });
});
