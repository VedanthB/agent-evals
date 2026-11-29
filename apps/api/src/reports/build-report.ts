import {
  configChanges,
  EQUIVALENCE_MARGIN,
  type Arm,
  type ArmReport,
  type CheckPassRate,
  type Distribution,
  type ExperimentReport,
  type ExperimentSnapshot,
  type ExperimentSummary,
  type MatrixArm,
} from '@agent-evals/contracts';
import {
  comparePaired,
  passAllK,
  quantile,
  summarizeArm,
  tasksNeeded,
  type Comparison,
  type TaskPair,
} from '@agent-evals/stats';
import type { runs } from '../database/schema.js';
import { typicalDetectableEffect } from '../experiments/planning.js';
import { analysisRows, passRatePairs } from '../experiments/pairing.js';

export type ReportRun = Pick<
  typeof runs.$inferSelect,
  | 'id'
  | 'taskId'
  | 'arm'
  | 'trial'
  | 'status'
  | 'outcome'
  | 'score'
  | 'costUsd'
  | 'durationMs'
  | 'turns'
  | 'toolCalls'
  | 'usage'
>;
type SkillUptake = Record<Arm, ArmReport['skillUptake']>;

function distribution(values: number[]): Distribution {
  if (values.length === 0) return { mean: null, median: null, p90: null };
  return {
    mean: values.reduce((sum, value) => sum + value, 0) / values.length,
    median: quantile(values, 0.5),
    p90: quantile(values, 0.9),
  };
}

const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * Recorded final-attempt costs of finished runs, including failures and errors, per pass.
 * Experiment spend also includes charges from earlier attempts.
 */
export function costPerPass(
  rows: { status: string; outcome: string | null; costUsd: number | null }[],
) {
  const finished = rows.filter((row) => row.status === 'finished' && row.outcome !== 'cancelled');
  const passes = finished.filter((row) => row.outcome === 'passed').length;
  if (passes === 0 || finished.some((row) => row.costUsd === null)) return null;
  return finished.reduce((sum, row) => sum + (row.costUsd ?? 0), 0) / passes;
}

/** How to narrow the interval: tasks needed for a 10- and 20-point effect at this spread. */
function planning(comparison: Comparison) {
  const sd = comparison.sdDifference;
  return {
    sdDifference: sd,
    typicalDetectable: typicalDetectableEffect(comparison.n),
    tasksFor10Points: sd === null ? null : tasksNeeded(sd, 0.1),
    tasksFor20Points: sd === null ? null : tasksNeeded(sd, 0.2),
  };
}

/** The headline and arm means use the same paired tasks. The matrix retains every trial. */
export function buildExperimentReport({
  experiment,
  snapshot,
  rows,
  skillUptake,
  checkPassRates,
}: {
  experiment: ExperimentSummary;
  snapshot: ExperimentSnapshot;
  rows: ReportRun[];
  skillUptake: SkillUptake;
  checkPassRates: CheckPassRate[];
}): ExperimentReport {
  const finished = rows.filter((row) => row.status === 'finished');
  const taskIds = snapshot.tasks.map((task) => task.id);
  function groupByTaskArm(input: ReportRun[]) {
    const groups = new Map<string, ReportRun[]>();
    for (const row of input) {
      const key = `${row.taskId}|${row.arm}`;
      const group = groups.get(key);
      if (group) group.push(row);
      else groups.set(key, [row]);
    }
    return groups;
  }
  const cells = groupByTaskArm(rows);
  const analysis = analysisRows(rows, experiment.status, taskIds.length);
  const analysisCells = analysis === rows ? cells : groupByTaskArm(analysis);
  const isJudged = (row: ReportRun) => row.outcome === 'passed' || row.outcome === 'failed';
  const judgedIn = (taskId: string, arm: Arm) =>
    (analysisCells.get(`${taskId}|${arm}`) ?? []).filter(isJudged);

  const perTask = snapshot.tasks.map((task) => {
    const matrixArm = (arm: Arm): MatrixArm => {
      const all = (cells.get(`${task.id}|${arm}`) ?? []).sort((a, b) => a.trial - b.trial);
      const done = all.filter(isJudged);
      const passes = done.filter((row) => row.outcome === 'passed').length;
      return {
        trials: all.map((row) => ({
          runId: row.id,
          trial: row.trial,
          status: row.status,
          outcome: row.outcome,
          score: row.score,
        })),
        completed: done.length,
        passes,
        passRate: done.length ? passes / done.length : null,
        meanScore: done.length ? average(done.map((row) => row.score ?? 0)) : null,
      };
    };
    const arms = { baseline: matrixArm('baseline'), candidate: matrixArm('candidate') };
    const difference =
      arms.baseline.passRate !== null && arms.candidate.passRate !== null
        ? arms.candidate.passRate - arms.baseline.passRate
        : null;
    return {
      taskId: task.id,
      title: task.definition.title,
      tags: task.definition.tags,
      arms,
      difference,
    };
  });

  const pairsFor = (value: (taskId: string, arm: Arm) => number | null): TaskPair[] =>
    taskIds.flatMap((taskId) => {
      const baseline = value(taskId, 'baseline');
      const candidate = value(taskId, 'candidate');
      return baseline === null || candidate === null ? [] : [{ taskId, baseline, candidate }];
    });
  const scoreMean = (taskId: string, arm: Arm) => {
    const done = judgedIn(taskId, arm);
    return done.length ? average(done.map((row) => row.score ?? 0)) : null;
  };
  // Sensitivity: errored runs counted as failures instead of being excluded.
  const passRateErroredAsFailed = (taskId: string, arm: Arm) => {
    const done = (analysisCells.get(`${taskId}|${arm}`) ?? []).filter(
      (row) => row.outcome === 'passed' || row.outcome === 'failed' || row.outcome === 'errored',
    );
    return done.length ? done.filter((row) => row.outcome === 'passed').length / done.length : null;
  };
  const metricMean = (pick: (row: ReportRun) => number | null) => (taskId: string, arm: Arm) => {
    const values = judgedIn(taskId, arm)
      .map(pick)
      .filter((value): value is number => value !== null);
    return values.length ? average(values) : null;
  };

  // Pass rate and score share one scale, so "the same within ±10 points" applies to both.
  const passPairs = passRatePairs(analysis, taskIds);
  const scorePairs = pairsFor(scoreMean);
  const passComparison = comparePaired(passPairs, 0.05, EQUIVALENCE_MARGIN);
  const scoreComparison = comparePaired(scorePairs, 0.05, EQUIVALENCE_MARGIN);
  const sensitivity = comparePaired(pairsFor(passRateErroredAsFailed), 0.05, EQUIVALENCE_MARGIN);

  const summarize = (arm: Arm): ArmReport => {
    const armRuns = finished.filter((row) => row.arm === arm);
    const armJudged = armRuns.filter((row) => row.outcome === 'passed' || row.outcome === 'failed');
    const passK = taskIds
      .map((id) => {
        const done = judgedIn(id, arm);
        return passAllK(
          done.filter((row) => row.outcome === 'passed').length,
          done.length,
          experiment.trialsPerTask,
        );
      })
      .filter((value): value is number => value !== null);
    const flaky = perTask
      .filter(
        (task) =>
          task.arms[arm].completed > 1 &&
          task.arms[arm].passes > 0 &&
          task.arms[arm].passes < task.arms[arm].completed,
      )
      .map((task) => task.taskId);
    const config = snapshot.configs[arm].definition;
    return {
      configId: config.id,
      configName: config.name,
      modelId: config.model.id,
      passRate: summarizeArm(passPairs.map((pair) => pair[arm])),
      score: summarizeArm(scorePairs.map((pair) => pair[arm])),
      passAllTrials: passK.length ? average(passK) : null,
      flakyTasks: flaky,
      runs: {
        judged: armJudged.length,
        errored: armRuns.filter((row) => row.outcome === 'errored').length,
        cancelled: armRuns.filter((row) => row.outcome === 'cancelled').length,
        erroredRate: armRuns.length
          ? armRuns.filter((row) => row.outcome === 'errored').length / armRuns.length
          : 0,
      },
      costUsd: distribution(
        armJudged.map((row) => row.costUsd).filter((v): v is number => v !== null),
      ),
      costPerPassUsd: costPerPass(armRuns),
      durationSeconds: distribution(armJudged.map((row) => (row.durationMs ?? 0) / 1000)),
      turns: distribution(armJudged.map((row) => row.turns).filter((v): v is number => v !== null)),
      toolCalls: distribution(
        armJudged.map((row) => row.toolCalls).filter((v): v is number => v !== null),
      ),
      totalTokens: distribution(
        armJudged
          .map((row) => row.usage?.totalTokens)
          .filter((v): v is number => typeof v === 'number'),
      ),
      skillUptake: skillUptake[arm],
    };
  };

  const secondary = {
    costUsd: comparePaired(pairsFor(metricMean((row) => row.costUsd))),
    durationSeconds: comparePaired(pairsFor(metricMean((row) => (row.durationMs ?? 0) / 1000))),
    turns: comparePaired(pairsFor(metricMean((row) => row.turns))),
  };

  return {
    experiment,
    hypothesis: experiment.hypothesis,
    hermes: snapshot.hermes,
    configChanges: configChanges(
      snapshot.configs.baseline.definition,
      snapshot.configs.candidate.definition,
    ),
    arms: { baseline: summarize('baseline'), candidate: summarize('candidate') },
    comparison: {
      passRate: passComparison,
      score: scoreComparison,
      erroredCountedAsFailed: {
        verdict: sensitivity.verdict,
        meanDifference: sensitivity.meanDifference,
        ci: sensitivity.ci,
        changesVerdict: sensitivity.verdict !== passComparison.verdict,
      },
      planning: planning(passComparison),
      secondary,
    },
    checks: checkPassRates,
    tasks: perTask,
  };
}
