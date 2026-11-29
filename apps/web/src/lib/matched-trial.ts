import type { MatrixTask, MatrixTrial } from '@agent-evals/contracts';

export interface TaskExample {
  task: MatrixTask;
  baseline: MatrixTrial;
  candidate: MatrixTrial;
}

function judged(trial: MatrixTrial) {
  return trial.status === 'finished' && (trial.outcome === 'passed' || trial.outcome === 'failed');
}

export function exampleFor(task: MatrixTask, trialNumber?: string): TaskExample | undefined {
  const pairs = task.arms.baseline.trials.flatMap((baseline) => {
    const candidate = task.arms.candidate.trials.find((trial) => trial.trial === baseline.trial);
    return candidate ? [{ task, baseline, candidate }] : [];
  });
  const selected = pairs.find(({ baseline }) => String(baseline.trial) === trialNumber);
  if (selected) return selected;

  const finished = pairs.filter(({ baseline, candidate }) => judged(baseline) && judged(candidate));
  return (
    finished.find(({ baseline, candidate }) => baseline.outcome !== candidate.outcome) ??
    finished[0]
  );
}

export function featuredTaskExample(tasks: readonly MatrixTask[]): TaskExample | undefined {
  const ranked = [...tasks].sort(
    (a, b) => Math.abs(b.difference ?? 0) - Math.abs(a.difference ?? 0),
  );
  for (const task of ranked) {
    const example = exampleFor(task);
    if (example) return example;
  }
  return undefined;
}
