import type { Arm, RunOutcome } from '@agent-evals/contracts';
import type { TaskPair } from '@agent-evals/stats';

export interface OutcomeRow {
  taskId: string;
  arm: Arm;
  outcome: RunOutcome | null;
}

/**
 * Pairs each task's pass rate in the two arms, counting judged runs only: errored and
 * cancelled runs are excluded, and a task without judged runs in both arms is left out.
 * Every verdict (the report and the experiment list) is computed from these pairs.
 *
 * @param taskOrder Order of the returned pairs; defaults to first appearance in `rows`.
 */
export function passRatePairs(
  rows: Iterable<OutcomeRow>,
  taskOrder?: readonly string[],
): TaskPair[] {
  const tally = new Map<string, Record<Arm, { passed: number; judged: number }>>();
  for (const row of rows) {
    if (row.outcome !== 'passed' && row.outcome !== 'failed') continue;
    let entry = tally.get(row.taskId);
    if (!entry) {
      entry = { baseline: { passed: 0, judged: 0 }, candidate: { passed: 0, judged: 0 } };
      tally.set(row.taskId, entry);
    }
    entry[row.arm].judged += 1;
    if (row.outcome === 'passed') entry[row.arm].passed += 1;
  }
  return (taskOrder ?? [...tally.keys()]).flatMap((taskId) => {
    const entry = tally.get(taskId);
    if (!entry || entry.baseline.judged === 0 || entry.candidate.judged === 0) return [];
    return [
      {
        taskId,
        baseline: entry.baseline.passed / entry.baseline.judged,
        candidate: entry.candidate.passed / entry.candidate.judged,
      },
    ];
  });
}
