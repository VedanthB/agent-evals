import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type {
  AgentConfigDefinition,
  CreateExperiment,
  ExperimentEstimate,
  ExperimentResult,
  ExperimentSnapshot,
  ExperimentSummary,
  RunSummary,
} from '@agent-evals/contracts';
import { comparePaired } from '@agent-evals/stats';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { DATABASE, type Database } from '../database/database.module.js';
import {
  agentConfigs,
  checkResults,
  experiments,
  runs,
  skills,
  suites,
  tasks,
} from '../database/schema.js';
import { ModelsService } from '../models/models.service.js';
import { RuntimeService } from '../models/runtime.service.js';
import { passRatePairs, type OutcomeRow } from '../reports/pairing.js';
import { minimumDetectableEffect } from './planning.js';

/** Planning assumptions for how long one run takes, until history exists. */
const PLANNING_RUN_SECONDS = 60;
const MOCK_RUN_SECONDS = 2;

type ExperimentRow = typeof experiments.$inferSelect;
type RunRow = typeof runs.$inferSelect;

/** `failedChecks` lists the latest attempt's failed check ids, required ones first. */
export function toRunSummary(row: RunRow, failedChecks: string[] = []): RunSummary {
  return {
    id: row.id,
    experimentId: row.experimentId,
    arm: row.arm,
    taskId: row.taskId,
    trial: row.trial,
    status: row.status,
    attempt: row.attempt,
    outcome: row.outcome,
    score: row.score,
    exitReason: row.exitReason,
    errorKind: row.errorKind,
    errorMessage: row.errorMessage,
    costUsd: row.costUsd,
    costStatus: row.costStatus,
    durationMs: row.durationMs,
    turns: row.turns,
    toolCalls: row.toolCalls,
    startedAt: row.startedAt?.toISOString() ?? null,
    finishedAt: row.finishedAt?.toISOString() ?? null,
    failedChecks,
  };
}

@Injectable()
export class ExperimentsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly models: ModelsService,
    private readonly runtime: RuntimeService,
  ) {}

  /** Everything needed to launch, validated; shared by estimate and create. */
  private async plan(input: CreateExperiment) {
    const suite = await this.db.query.suites.findFirst({ where: eq(suites.id, input.suiteId) });
    if (!suite) throw new NotFoundException(`Suite "${input.suiteId}" not found`);

    let suiteTasks = await this.db.query.tasks.findMany({
      where: eq(tasks.suiteId, suite.id),
      orderBy: (task, { asc }) => [asc(task.slug)],
    });
    if (input.taskIds) {
      const wanted = new Set(input.taskIds);
      const unknown = input.taskIds.filter((id) => !suiteTasks.some((task) => task.id === id));
      if (unknown.length)
        throw new NotFoundException(`Unknown task(s) in this suite: ${unknown.join(', ')}`);
      suiteTasks = suiteTasks.filter((task) => wanted.has(task.id));
    }
    if (suiteTasks.length === 0) throw new UnprocessableEntityException('The suite has no tasks');

    const configIds = [...new Set([input.baselineConfigId, input.candidateConfigId])];
    const configRows = await this.db.query.agentConfigs.findMany({
      where: inArray(agentConfigs.id, configIds),
    });
    const byId = new Map(configRows.map((row) => [row.id, row]));
    for (const id of configIds) {
      if (!byId.has(id)) throw new NotFoundException(`Config "${id}" not found`);
    }
    const baseline = byId.get(input.baselineConfigId)!;
    const candidate = byId.get(input.candidateConfigId)!;

    const runtime = await this.runtime.describe();
    for (const config of [baseline, candidate])
      this.checkToolsets(config.definition, runtime.toolsets);

    const skillIds = [...new Set([...baseline.definition.skills, ...candidate.definition.skills])];
    const skillRows = skillIds.length
      ? await this.db.query.skills.findMany({ where: inArray(skills.id, skillIds) })
      : [];

    return { suite, suiteTasks, baseline, candidate, skillRows, runtime };
  }

  private checkToolsets(
    definition: AgentConfigDefinition,
    available: Record<string, string[]> | null,
  ): void {
    if (!available) return;
    const unknown = definition.toolsets.filter((toolset) => !(toolset in available));
    if (unknown.length) {
      throw new UnprocessableEntityException(
        `Config "${definition.id}" uses toolsets this Hermes does not have: ${unknown.join(', ')}`,
      );
    }
  }

  /**
   * Real models cost money, so they need a key the operator configured on purpose. Without
   * one only the offline mock model can run (DESIGN.md §12, spend gate). Estimating is
   * always allowed, so a paid experiment can be planned before the key exists.
   */
  private spendGateProblem(definitions: AgentConfigDefinition[]): string | null {
    const paid = [
      ...new Set(
        definitions.filter((d) => d.model.provider === 'openrouter').map((d) => `"${d.id}"`),
      ),
    ];
    if (paid.length === 0 || this.config.OPENROUTER_API_KEY) return null;
    return (
      `Config(s) ${paid.join(', ')} use a paid OpenRouter model, and no OPENROUTER_API_KEY is ` +
      'configured. Add the key to .env to run real models, or use the mock configs.'
    );
  }

  /**
   * Cost, duration and sensitivity of a draft experiment. The same config may serve as both
   * baseline and candidate: that A/A design checks the platform reports no difference.
   */
  async estimate(input: CreateExperiment): Promise<ExperimentEstimate> {
    const { suiteTasks, baseline, candidate } = await this.plan(input);
    const blocker = this.spendGateProblem([baseline.definition, candidate.definition]);
    const arms = await Promise.all(
      (
        [
          ['baseline', baseline],
          ['candidate', candidate],
        ] as const
      ).map(async ([arm, row]) => ({
        arm,
        configId: row.id,
        modelId: row.definition.model.id,
        runCostUsd:
          row.definition.model.provider === 'mock'
            ? 0
            : await this.models.estimatedRunCostUsd(row.definition.model.id),
      })),
    );
    const runsPerArm = suiteTasks.length * input.trialsPerTask;
    const costs = arms.map((arm) => arm.runCostUsd);
    const totalCostUsd = costs.every((cost) => cost !== null)
      ? costs.reduce<number>((sum, cost) => sum + (cost ?? 0) * runsPerArm, 0)
      : null;
    const detectable = minimumDetectableEffect(suiteTasks.length);
    const warnings: string[] = [];
    if (suiteTasks.length < 6)
      warnings.push('Fewer than 6 tasks: the report cannot reach a verdict.');
    if (totalCostUsd === null)
      warnings.push('A model price is unknown, so the cost cannot be estimated.');
    if (totalCostUsd !== null && totalCostUsd > input.budgetUsd) {
      warnings.push(
        `The estimate ($${totalCostUsd.toFixed(2)}) is above the budget ($${input.budgetUsd.toFixed(2)}); ` +
          'the experiment will stop when the budget runs out.',
      );
    }
    return {
      runs: runsPerArm * 2,
      tasks: suiteTasks.length,
      arms,
      totalCostUsd,
      durationMinutes: Math.ceil(
        [baseline, candidate].reduce(
          (seconds, row) =>
            seconds +
            runsPerArm *
              (row.definition.model.provider === 'mock' ? MOCK_RUN_SECONDS : PLANNING_RUN_SECONDS),
          0,
        ) /
          60 /
          this.config.WORKER_CONCURRENCY,
      ),
      detectablePoints: detectable === null ? null : Math.round(detectable * 100),
      warnings,
      blocker,
    };
  }

  async create(input: CreateExperiment): Promise<ExperimentSummary> {
    const { suite, suiteTasks, baseline, candidate, skillRows, runtime } = await this.plan(input);
    const blocker = this.spendGateProblem([baseline.definition, candidate.definition]);
    if (blocker) throw new UnprocessableEntityException(blocker);
    const estimate = await this.estimate(input);
    const estimatedRunCostUsd =
      estimate.arms.reduce((sum, arm) => sum + (arm.runCostUsd ?? 0), 0) /
      Math.max(estimate.arms.length, 1);

    const snapshot: ExperimentSnapshot = {
      suite: { definition: suite.definition, contentHash: suite.contentHash },
      tasks: suiteTasks.map((task) => ({
        id: task.id,
        definition: task.definition,
        files: task.files,
        contentHash: task.contentHash,
      })),
      configs: {
        baseline: { definition: baseline.definition, contentHash: baseline.contentHash },
        candidate: { definition: candidate.definition, contentHash: candidate.contentHash },
      },
      skills: skillRows.map((skill) => ({
        id: skill.id,
        category: skill.category,
        files: skill.files,
        contentHash: skill.contentHash,
      })),
      hermes: runtime.hermes,
    };

    const experimentId = await this.db.transaction(async (tx) => {
      const [experiment] = await tx
        .insert(experiments)
        .values({
          name: input.name,
          hypothesis: input.hypothesis,
          suiteId: suite.id,
          baselineConfigId: baseline.id,
          candidateConfigId: candidate.id,
          trialsPerTask: input.trialsPerTask,
          budgetUsd: input.budgetUsd,
          estimatedRunCostUsd,
          snapshot,
        })
        .returning({ id: experiments.id });
      if (!experiment) throw new Error('Experiment insert returned no row');

      // Trial-major, then task, then arm: after each round every task has run under both
      // configs, so stopping early still leaves a balanced, paired sample.
      const rows: (typeof runs.$inferInsert)[] = [];
      let order = 0;
      for (let trial = 1; trial <= input.trialsPerTask; trial += 1) {
        for (const task of suiteTasks) {
          for (const arm of ['baseline', 'candidate'] as const) {
            rows.push({
              experimentId: experiment.id,
              arm,
              taskId: task.id,
              trial,
              queueOrder: order++,
            });
          }
        }
      }
      await tx.insert(runs).values(rows);
      return experiment.id;
    });
    return this.get(experimentId);
  }

  private async progressFor(ids: string[]) {
    if (ids.length === 0) return new Map<string, ExperimentSummary['progress']>();
    const counts = await this.db
      .select({
        experimentId: runs.experimentId,
        status: runs.status,
        outcome: runs.outcome,
        count: sql<number>`count(*)::int`,
      })
      .from(runs)
      .where(inArray(runs.experimentId, ids))
      .groupBy(runs.experimentId, runs.status, runs.outcome);
    const progress = new Map<string, ExperimentSummary['progress']>();
    for (const id of ids) {
      progress.set(id, {
        total: 0,
        queued: 0,
        running: 0,
        finished: 0,
        passed: 0,
        failed: 0,
        errored: 0,
        cancelled: 0,
      });
    }
    for (const row of counts) {
      const entry = progress.get(row.experimentId)!;
      entry.total += row.count;
      entry[row.status] += row.count;
      if (row.status === 'finished' && row.outcome) entry[row.outcome] += row.count;
    }
    return progress;
  }

  /** The headline comparison per experiment, from one query over judged runs. */
  private async resultsFor(ids: string[]) {
    const results = new Map<string, ExperimentResult>();
    if (ids.length === 0) return results;
    const rows = await this.db
      .select({
        experimentId: runs.experimentId,
        taskId: runs.taskId,
        arm: runs.arm,
        outcome: runs.outcome,
      })
      .from(runs)
      .where(and(inArray(runs.experimentId, ids), inArray(runs.outcome, ['passed', 'failed'])));
    const byExperiment = new Map<string, OutcomeRow[]>();
    for (const row of rows) {
      byExperiment.set(row.experimentId, [...(byExperiment.get(row.experimentId) ?? []), row]);
    }
    for (const [id, outcomes] of byExperiment) {
      const comparison = comparePaired(passRatePairs(outcomes));
      if (comparison.n === 0) continue;
      results.set(id, {
        verdict: comparison.verdict,
        n: comparison.n,
        meanDifference: comparison.meanDifference,
        ci: comparison.ci,
      });
    }
    return results;
  }

  private toSummary(
    row: ExperimentRow,
    progress: ExperimentSummary['progress'],
    result: ExperimentResult | null,
  ): ExperimentSummary {
    return {
      id: row.id,
      name: row.name,
      hypothesis: row.hypothesis,
      suiteId: row.suiteId,
      baselineConfigId: row.baselineConfigId,
      candidateConfigId: row.candidateConfigId,
      trialsPerTask: row.trialsPerTask,
      budgetUsd: row.budgetUsd,
      spentUsd: row.spentUsd,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      startedAt: row.startedAt?.toISOString() ?? null,
      finishedAt: row.finishedAt?.toISOString() ?? null,
      progress,
      result,
    };
  }

  async list(): Promise<ExperimentSummary[]> {
    const rows = await this.db.select().from(experiments).orderBy(desc(experiments.createdAt));
    const ids = rows.map((row) => row.id);
    const [progress, results] = await Promise.all([this.progressFor(ids), this.resultsFor(ids)]);
    return rows.map((row) =>
      this.toSummary(row, progress.get(row.id)!, results.get(row.id) ?? null),
    );
  }

  async getRow(id: string): Promise<ExperimentRow> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BadRequestException('Invalid experiment id');
    const row = await this.db.query.experiments.findFirst({ where: eq(experiments.id, id) });
    if (!row) throw new NotFoundException(`Experiment "${id}" not found`);
    return row;
  }

  async get(id: string): Promise<ExperimentSummary> {
    const row = await this.getRow(id);
    const [progress, results] = await Promise.all([this.progressFor([id]), this.resultsFor([id])]);
    return this.toSummary(row, progress.get(id)!, results.get(id) ?? null);
  }

  /** The configs and task list an experiment ran, without file contents. */
  async definition(id: string) {
    const row = await this.getRow(id);
    const { snapshot } = row;
    return {
      suite: snapshot.suite,
      configs: snapshot.configs,
      hermes: snapshot.hermes,
      tasks: snapshot.tasks.map((task) => ({
        id: task.id,
        title: task.definition.title,
        tags: task.definition.tags,
        contentHash: task.contentHash,
      })),
    };
  }

  async runsFor(id: string): Promise<RunSummary[]> {
    await this.getRow(id);
    const rows = await this.db
      .select()
      .from(runs)
      .where(eq(runs.experimentId, id))
      .orderBy(runs.taskId, runs.arm, runs.trial);
    const failures = await this.db
      .select({
        runId: checkResults.runId,
        attempt: checkResults.attempt,
        checkId: checkResults.checkId,
        required: checkResults.required,
      })
      .from(checkResults)
      .innerJoin(runs, eq(runs.id, checkResults.runId))
      .where(
        and(
          eq(runs.experimentId, id),
          eq(checkResults.passed, false),
          eq(checkResults.attempt, runs.attempt),
        ),
      )
      .orderBy(desc(checkResults.required), checkResults.id);
    const failed = new Map<string, string[]>();
    for (const failure of failures) {
      failed.set(failure.runId, [...(failed.get(failure.runId) ?? []), failure.checkId]);
    }
    return rows.map((row) => toRunSummary(row, failed.get(row.id)));
  }

  /** Records the request; the worker stops the runs (only the worker changes running runs). */
  async cancel(id: string): Promise<ExperimentSummary> {
    const row = await this.getRow(id);
    if (['completed', 'cancelled', 'stopped_budget'].includes(row.status)) {
      throw new ConflictException(`The experiment is already ${row.status}`);
    }
    await this.db
      .update(experiments)
      .set({ cancelRequestedAt: new Date() })
      .where(eq(experiments.id, id));
    return this.get(id);
  }

  /** Puts errored runs back in the queue, keeping their attempt history. */
  async retryErrored(id: string): Promise<ExperimentSummary> {
    const row = await this.getRow(id);
    if (row.cancelRequestedAt) throw new ConflictException('The experiment was cancelled');
    await this.db.transaction(async (tx) => {
      const requeued = await tx
        .update(runs)
        .set({
          status: 'queued',
          outcome: null,
          notBefore: null,
          leaseToken: null,
          workerId: null,
          finishedAt: null,
        })
        .where(
          and(eq(runs.experimentId, id), eq(runs.status, 'finished'), eq(runs.outcome, 'errored')),
        )
        .returning({ id: runs.id });
      if (requeued.length) {
        await tx
          .update(experiments)
          .set({ status: 'running', finishedAt: null })
          .where(eq(experiments.id, id));
      }
    });
    return this.get(id);
  }
}
