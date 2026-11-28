/**
 * Builds an experiment's report from its stored runs, on request (DESIGN.md §8, §11).
 * Nothing here is cached: the report can never drift from the runs it summarizes.
 */
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  configChanges,
  EQUIVALENCE_MARGIN,
  type Arm,
  type ExperimentSnapshot,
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
import { DATABASE, type Database } from '../database/database.module.js';
import { checkResults, runEvents, runs } from '../database/schema.js';
import { ExperimentsService } from '../experiments/experiments.service.js';
import { typicalDetectableEffect } from '../experiments/planning.js';
import { passRatePairs } from '../experiments/pairing.js';

type RunRow = typeof runs.$inferSelect;

const ARMS: Arm[] = ['baseline', 'candidate'];

interface Distribution {
  mean: number | null;
  median: number | null;
  p90: number | null;
}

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
 * Spend per passed run, counting what failed and errored runs cost too: the price of one
 * success, which is what a cheaper but weaker model has to beat.
 */
export function costPerPass(
  rows: { status: string; outcome: string | null; costUsd: number | null }[],
) {
  const finished = rows.filter((row) => row.status === 'finished' && row.outcome !== 'cancelled');
  const passes = finished.filter((row) => row.outcome === 'passed').length;
  if (passes === 0 || finished.some((row) => row.costUsd === null)) return null;
  return finished.reduce((sum, row) => sum + (row.costUsd ?? 0), 0) / passes;
}

@Injectable()
export class ReportsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly experiments: ExperimentsService,
  ) {}

  async report(experimentId: string) {
    const experiment = await this.experiments.getRow(experimentId);
    const summary = await this.experiments.get(experimentId);
    const snapshot: ExperimentSnapshot = await this.experiments.snapshotOf(experimentId);
    const rows = await this.db.select().from(runs).where(eq(runs.experimentId, experimentId));
    const finished = rows.filter((row) => row.status === 'finished');
    const judged = finished.filter((row) => row.outcome === 'passed' || row.outcome === 'failed');

    const skillUptake = await this.skillUptake(rows, snapshot);
    const checkPassRates = await this.checkPassRates(judged);

    const taskIds = snapshot.tasks.map((task) => task.id);
    const cells = new Map<string, RunRow[]>();
    for (const row of rows) {
      const key = `${row.taskId}|${row.arm}`;
      cells.set(key, [...(cells.get(key) ?? []), row]);
    }
    const judgedIn = (taskId: string, arm: Arm) =>
      (cells.get(`${taskId}|${arm}`) ?? []).filter(
        (row) => row.outcome === 'passed' || row.outcome === 'failed',
      );

    const perTask = snapshot.tasks.map((task) => {
      const arms = Object.fromEntries(
        ARMS.map((arm) => {
          const all = (cells.get(`${task.id}|${arm}`) ?? []).sort((a, b) => a.trial - b.trial);
          const done = judgedIn(task.id, arm);
          const passes = done.filter((row) => row.outcome === 'passed').length;
          return [
            arm,
            {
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
            },
          ];
        }),
      ) as Record<
        Arm,
        {
          completed: number;
          passes: number;
          passRate: number | null;
          meanScore: number | null;
          trials: unknown[];
        }
      >;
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
    const passRate = (taskId: string, arm: Arm) => {
      const done = judgedIn(taskId, arm);
      return done.length
        ? done.filter((row) => row.outcome === 'passed').length / done.length
        : null;
    };
    const scoreMean = (taskId: string, arm: Arm) => {
      const done = judgedIn(taskId, arm);
      return done.length ? average(done.map((row) => row.score ?? 0)) : null;
    };
    // Sensitivity: errored runs counted as failures instead of being excluded.
    const passRateErroredAsFailed = (taskId: string, arm: Arm) => {
      const done = (cells.get(`${taskId}|${arm}`) ?? []).filter(
        (row) => row.outcome === 'passed' || row.outcome === 'failed' || row.outcome === 'errored',
      );
      return done.length
        ? done.filter((row) => row.outcome === 'passed').length / done.length
        : null;
    };
    const metricMean = (pick: (row: RunRow) => number | null) => (taskId: string, arm: Arm) => {
      const values = judgedIn(taskId, arm)
        .map(pick)
        .filter((value): value is number => value !== null);
      return values.length ? average(values) : null;
    };

    // Pass rate and score share one scale, so "the same within ±10 points" applies to both.
    const passComparison = comparePaired(passRatePairs(rows, taskIds), 0.05, EQUIVALENCE_MARGIN);
    const scoreComparison = comparePaired(pairsFor(scoreMean), 0.05, EQUIVALENCE_MARGIN);
    const sensitivity = comparePaired(pairsFor(passRateErroredAsFailed), 0.05, EQUIVALENCE_MARGIN);

    const armSummaries = Object.fromEntries(
      ARMS.map((arm) => {
        const taskPassRates = taskIds
          .map((id) => passRate(id, arm))
          .filter((v): v is number => v !== null);
        const taskScores = taskIds
          .map((id) => scoreMean(id, arm))
          .filter((v): v is number => v !== null);
        const armRuns = finished.filter((row) => row.arm === arm);
        const armJudged = armRuns.filter(
          (row) => row.outcome === 'passed' || row.outcome === 'failed',
        );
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
        return [
          arm,
          {
            configId: config.id,
            configName: config.name,
            modelId: config.model.id,
            passRate: summarizeArm(taskPassRates),
            score: summarizeArm(taskScores),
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
            turns: distribution(
              armJudged.map((row) => row.turns).filter((v): v is number => v !== null),
            ),
            toolCalls: distribution(
              armJudged.map((row) => row.toolCalls).filter((v): v is number => v !== null),
            ),
            totalTokens: distribution(
              armJudged
                .map((row) => row.usage?.totalTokens)
                .filter((v): v is number => typeof v === 'number'),
            ),
            skillUptake: skillUptake[arm],
          },
        ];
      }),
    );

    const secondary = {
      costUsd: comparePaired(pairsFor(metricMean((row) => row.costUsd))),
      durationSeconds: comparePaired(pairsFor(metricMean((row) => (row.durationMs ?? 0) / 1000))),
      turns: comparePaired(pairsFor(metricMean((row) => row.turns))),
    };

    return {
      experiment: summary,
      hypothesis: experiment.hypothesis,
      hermes: snapshot.hermes,
      configChanges: configChanges(
        snapshot.configs.baseline.definition,
        snapshot.configs.candidate.definition,
      ),
      arms: armSummaries,
      comparison: {
        passRate: passComparison,
        score: scoreComparison,
        erroredCountedAsFailed: {
          verdict: sensitivity.verdict,
          meanDifference: sensitivity.meanDifference,
          ci: sensitivity.ci,
          changesVerdict: sensitivity.verdict !== passComparison.verdict,
        },
        planning: this.planning(passComparison),
        secondary,
      },
      checks: checkPassRates,
      tasks: perTask,
    };
  }

  /** How to narrow the interval: tasks needed for a 10- and 20-point effect at this spread. */
  private planning(comparison: Comparison) {
    const sd = comparison.sdDifference;
    return {
      sdDifference: sd,
      typicalDetectable: typicalDetectableEffect(comparison.n),
      tasksFor10Points: sd === null ? null : tasksNeeded(sd, 0.1),
      tasksFor20Points: sd === null ? null : tasksNeeded(sd, 0.2),
    };
  }

  /** Share of each arm's runs in which the agent loaded a skill it had installed. */
  private async skillUptake(rows: RunRow[], snapshot: ExperimentSnapshot) {
    const result: Record<
      Arm,
      { installed: string[]; runs: number; runsWithSkillView: number; rate: number | null }
    > = {
      baseline: {
        installed: snapshot.configs.baseline.definition.skills,
        runs: 0,
        runsWithSkillView: 0,
        rate: null,
      },
      candidate: {
        installed: snapshot.configs.candidate.definition.skills,
        runs: 0,
        runsWithSkillView: 0,
        rate: null,
      },
    };
    const finished = rows.filter((row) => row.outcome === 'passed' || row.outcome === 'failed');
    if (finished.length === 0) return result;
    // Only a `skill_view` of a skill this arm installed counts; Hermes's skill tool takes
    // the skill as its `name` argument.
    const viewed = await this.db
      .selectDistinct({
        runId: runEvents.runId,
        attempt: runEvents.attempt,
        skill: sql<string>`${runEvents.payload}->'args'->>'name'`,
      })
      .from(runEvents)
      .where(
        and(
          inArray(
            runEvents.runId,
            finished.map((row) => row.id),
          ),
          eq(runEvents.type, 'tool.started'),
          sql`${runEvents.payload}->>'name' = 'skill_view'`,
        ),
      );
    for (const arm of ARMS) {
      if (result[arm].installed.length === 0) continue;
      const installed = result[arm].installed;
      const viewedKeys = new Set(
        viewed
          .filter((row) => {
            // Hermes names a skill by its name or by category/name; a substring match would
            // also count a view of a different skill that merely contains this one's name.
            const name = row.skill ?? '';
            return installed.some((skill) => name === skill || name.endsWith(`/${skill}`));
          })
          .map((row) => `${row.runId}:${row.attempt}`),
      );
      const armRuns = finished.filter((row) => row.arm === arm);
      const withView = armRuns.filter((row) => viewedKeys.has(`${row.id}:${row.attempt}`)).length;
      result[arm] = {
        ...result[arm],
        runs: armRuns.length,
        runsWithSkillView: withView,
        rate: armRuns.length ? withView / armRuns.length : null,
      };
    }
    return result;
  }

  /** Pass rate of every check per arm, so optional checks (like skill uptake) are visible. */
  private async checkPassRates(judged: RunRow[]) {
    if (judged.length === 0) return [];
    const latest = judged.map((row) => sql`(${row.id}::uuid, ${row.attempt})`);
    const results = await this.db
      .select({
        runId: checkResults.runId,
        checkId: checkResults.checkId,
        type: checkResults.type,
        required: checkResults.required,
        passed: checkResults.passed,
      })
      .from(checkResults)
      .where(
        sql`(${checkResults.runId}, ${checkResults.attempt}) IN (${sql.join(latest, sql`, `)})`,
      );
    const runsById = new Map(judged.map((row) => [row.id, row]));
    // Check ids are unique within a task, not across a suite, so results are kept per task.
    const byCheck = new Map<
      string,
      {
        taskId: string;
        checkId: string;
        type: string;
        required: boolean;
        counts: Record<Arm, { runs: number; passed: number }>;
      }
    >();
    for (const result of results) {
      const run = runsById.get(result.runId)!;
      const key = `${run.taskId}|${result.checkId}`;
      const entry = byCheck.get(key) ?? {
        taskId: run.taskId,
        checkId: result.checkId,
        type: result.type,
        required: result.required,
        counts: { baseline: { runs: 0, passed: 0 }, candidate: { runs: 0, passed: 0 } },
      };
      entry.counts[run.arm].runs += 1;
      if (result.passed) entry.counts[run.arm].passed += 1;
      byCheck.set(key, entry);
    }
    return [...byCheck.values()].sort(
      (a, b) => a.taskId.localeCompare(b.taskId) || a.checkId.localeCompare(b.checkId),
    );
  }
}
