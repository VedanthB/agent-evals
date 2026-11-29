import { createHash } from 'node:crypto';
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, desc, eq, getTableColumns, inArray, isNull, sql } from 'drizzle-orm';
import { EQUIVALENCE_MARGIN } from '@agent-evals/contracts';
import type {
  AgentConfigDefinition,
  CreateExperiment,
  ExperimentEstimate,
  ExperimentResult,
  ExperimentSnapshot,
  ExperimentSummary,
  RunSummary,
  TaskRow,
} from '@agent-evals/contracts';
import { comparePaired, MIN_TASKS_FOR_VERDICT } from '@agent-evals/stats';
import { contentHash } from '../catalog/file-map.js';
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
import { analysisRows, passRatePairs, type OutcomeRow } from './pairing.js';
import { typicalDetectableEffect } from './planning.js';
import { fitsRunBudget } from './run-budget.js';
import { toRunSummary } from '../runs/run-summary.js';

/** Planning assumptions for how long one run takes, until history exists. */
const PLANNING_RUN_SECONDS = 60;
const MOCK_RUN_SECONDS = 2;

/**
 * An experiment without its snapshot. The snapshot holds every task's files and the skills,
 * hundreds of kilobytes, and only three readers need it (definition, snapshot task, report),
 * so the endpoints polled while an experiment runs never load it.
 */
type ExperimentRow = Omit<typeof experiments.$inferSelect, 'snapshot'> & { usesRealModel: boolean };
const { snapshot: _snapshot, ...experimentColumns } = getTableColumns(experiments);
const summaryColumns = {
  ...experimentColumns,
  usesRealModel: sql<boolean>`
    (${experiments.snapshot}->'configs'->'baseline'->'definition'->'model'->>'provider') IS DISTINCT FROM 'mock'
    OR
    (${experiments.snapshot}->'configs'->'candidate'->'definition'->'model'->>'provider') IS DISTINCT FROM 'mock'
  `,
};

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
    // A config can outlive a skill removed from library/skills; every run of that arm would
    // then error three times over, so refuse the plan instead.
    const missing = skillIds.filter((id) => !skillRows.some((row) => row.id === id));
    if (missing.length) {
      throw new UnprocessableEntityException(
        `Skill(s) ${missing.join(', ')} are not in the library; edit the config or add them.`,
      );
    }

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
    const keys = {
      anthropic: {
        name: 'Anthropic',
        variable: 'ANTHROPIC_API_KEY',
        set: this.config.ANTHROPIC_API_KEY,
      },
      openrouter: {
        name: 'OpenRouter',
        variable: 'OPENROUTER_API_KEY',
        set: this.config.OPENROUTER_API_KEY,
      },
    } as const;
    for (const provider of ['anthropic', 'openrouter'] as const) {
      const key = keys[provider];
      if (key.set) continue;
      const configs = [
        ...new Set(
          definitions.filter((d) => d.model.provider === provider).map((d) => `"${d.id}"`),
        ),
      ];
      if (configs.length === 0) continue;
      return (
        `Config(s) ${configs.join(', ')} use a paid ${key.name} model, and no ${key.variable} is ` +
        'configured. Add the key to .env to run this comparison.'
      );
    }
    return null;
  }

  /**
   * Cost, duration and sensitivity of a draft experiment. The same config may serve as both
   * baseline and candidate: that A/A design checks the platform reports no difference.
   */
  async estimate(input: CreateExperiment): Promise<ExperimentEstimate> {
    return this.estimateFor(input, await this.plan(input));
  }

  private async estimateFor(
    input: CreateExperiment,
    { suiteTasks, baseline, candidate }: Awaited<ReturnType<ExperimentsService['plan']>>,
  ): Promise<ExperimentEstimate> {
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
            : await this.models.estimatedRunCostUsd(
                row.definition.model.id,
                row.definition.model.provider,
              ),
      })),
    );
    // Without a price the budget cannot be enforced: the worker would reserve nothing per run.
    const unpriced = [
      ...new Set(arms.filter((arm) => arm.runCostUsd === null).map((arm) => arm.modelId)),
    ];
    const blocker =
      this.spendGateProblem([baseline.definition, candidate.definition]) ??
      (unpriced.length
        ? `No price is known for ${unpriced.join(', ')}, so the budget could not stop spending. ` +
          'Choose a model from the price list.'
        : null);
    const runsPerArm = suiteTasks.length * input.trialsPerTask;
    const costs = arms.map((arm) => arm.runCostUsd);
    const totalCostUsd = costs.every((cost) => cost !== null)
      ? costs.reduce<number>((sum, cost) => sum + (cost ?? 0) * runsPerArm, 0)
      : null;
    const tooFewTasks = suiteTasks.length < MIN_TASKS_FOR_VERDICT;
    const detectable = tooFewTasks ? null : typicalDetectableEffect(suiteTasks.length);
    const warnings: string[] = [];
    if (tooFewTasks)
      warnings.push(
        `A comparison needs at least ${MIN_TASKS_FOR_VERDICT} tasks to report a verdict. The individual runs will still be scored.`,
      );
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
    const planned = await this.plan(input);
    const { suite, suiteTasks, baseline, candidate, skillRows, runtime } = planned;
    const estimate = await this.estimateFor(input, planned);
    if (estimate.blocker) throw new UnprocessableEntityException(estimate.blocker);
    const baselineCost = estimate.arms.find((arm) => arm.arm === 'baseline')?.runCostUsd;
    const candidateCost = estimate.arms.find((arm) => arm.arm === 'candidate')?.runCostUsd;
    if (baselineCost == null || candidateCost == null)
      throw new Error('Experiment estimates must have a cost for both setups');

    const snapshot: ExperimentSnapshot = {
      suite: {
        definition: suite.definition,
        contentHash: contentHash({
          definition: suite.definition,
          tasks: suiteTasks.map((task) => task.contentHash),
        }),
      },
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
          estimatedRunCostUsd: (baselineCost + candidateCost) / 2,
          estimatedBaselineRunCostUsd: baselineCost,
          estimatedCandidateRunCostUsd: candidateCost,
          snapshot,
        })
        .returning({ id: experiments.id });
      if (!experiment) throw new Error('Experiment insert returned no row');

      // Trial-major, then task, then arm: after each round every task has run under both
      // configs, so stopping early still leaves a balanced, paired sample. Which arm of a pair
      // goes first comes from a hash of the ids: balanced over pairs, reproducible, and never
      // always the same arm (which a warm prompt cache or provider load could favour).
      const armOrder = (taskId: string, trial: number) =>
        createHash('sha256').update(`${experiment.id}:${taskId}:${trial}`).digest()[0]! % 2 === 0
          ? (['baseline', 'candidate'] as const)
          : (['candidate', 'baseline'] as const);
      const rows: (typeof runs.$inferInsert)[] = [];
      let order = 0;
      for (let trial = 1; trial <= input.trialsPerTask; trial += 1) {
        for (const task of suiteTasks) {
          for (const arm of armOrder(task.id, trial)) {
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

  /** The headline comparison per experiment, from one query over finished outcomes. */
  private async resultsFor(
    experiments: ExperimentRow[],
    progress: Map<string, ExperimentSummary['progress']>,
  ) {
    const ids = experiments.map((row) => row.id);
    const results = new Map<string, ExperimentResult>();
    if (ids.length === 0) return results;
    const rows = await this.db
      .select({
        experimentId: runs.experimentId,
        taskId: runs.taskId,
        arm: runs.arm,
        trial: runs.trial,
        outcome: runs.outcome,
      })
      .from(runs)
      .where(
        and(
          inArray(runs.experimentId, ids),
          inArray(runs.outcome, ['passed', 'failed', 'errored']),
        ),
      );
    const byExperiment = new Map<string, (OutcomeRow & { trial: number })[]>();
    for (const row of rows) {
      byExperiment.set(row.experimentId, [...(byExperiment.get(row.experimentId) ?? []), row]);
    }
    for (const row of experiments) {
      const taskCount = (progress.get(row.id)?.total ?? 0) / (2 * row.trialsPerTask);
      const outcomes = analysisRows(byExperiment.get(row.id) ?? [], row.status, taskCount);
      const comparison = comparePaired(passRatePairs(outcomes), 0.05, EQUIVALENCE_MARGIN);
      if (comparison.n === 0) continue;
      results.set(row.id, {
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
      usesRealModel: row.usesRealModel,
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
    const rows = await this.db
      .select(summaryColumns)
      .from(experiments)
      .orderBy(desc(experiments.createdAt));
    const ids = rows.map((row) => row.id);
    const progress = await this.progressFor(ids);
    const results = await this.resultsFor(rows, progress);
    return rows.map((row) =>
      this.toSummary(row, progress.get(row.id)!, results.get(row.id) ?? null),
    );
  }

  async getRow(id: string): Promise<ExperimentRow> {
    const [row] = await this.db
      .select(summaryColumns)
      .from(experiments)
      .where(eq(experiments.id, id));
    if (!row) throw new NotFoundException(`Experiment "${id}" not found`);
    return row;
  }

  /** What the experiment froze at launch: suite, tasks with their files, configs, skills. */
  async snapshotOf(id: string): Promise<ExperimentSnapshot> {
    const row = await this.db.query.experiments.findFirst({
      where: eq(experiments.id, id),
      columns: { snapshot: true },
    });
    if (!row) throw new NotFoundException(`Experiment "${id}" not found`);
    return row.snapshot;
  }

  async get(id: string): Promise<ExperimentSummary> {
    const row = await this.getRow(id);
    const progress = await this.progressFor([id]);
    const results = await this.resultsFor([row], progress);
    return this.toSummary(row, progress.get(id)!, results.get(id) ?? null);
  }

  /** The configs and task list an experiment ran, without file contents. */
  async definition(id: string) {
    const snapshot = await this.snapshotOf(id);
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

  /** A task exactly as this experiment ran it, from the snapshot taken at launch. */
  async snapshotTask(id: string, taskId: string): Promise<TaskRow> {
    const snapshot = await this.snapshotOf(id);
    const task = snapshot.tasks.find((candidate) => candidate.id === taskId);
    if (!task) throw new NotFoundException(`Task "${taskId}" is not part of this experiment`);
    return {
      id: task.id,
      suiteId: snapshot.suite.definition.id,
      slug: task.definition.id,
      title: task.definition.title,
      tags: task.definition.tags,
      definition: task.definition,
      files: task.files,
      contentHash: task.contentHash,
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
    // One conditional update, so a cancel that races the last run finishing can't stamp a
    // completed experiment as cancelled.
    const [updated] = await this.db
      .update(experiments)
      .set({ cancelRequestedAt: new Date() })
      .where(
        and(
          eq(experiments.id, id),
          inArray(experiments.status, ['queued', 'running']),
          isNull(experiments.cancelRequestedAt),
        ),
      )
      .returning({ id: experiments.id });
    if (!updated) {
      throw new ConflictException(
        row.cancelRequestedAt
          ? 'Cancelling was already requested'
          : `The experiment is already ${row.status}`,
      );
    }
    return this.get(id);
  }

  /** Puts errored runs back in the queue, keeping their attempt history. */
  async retryErrored(id: string): Promise<ExperimentSummary> {
    const budgetMessage =
      'The remaining budget cannot cover a retry. Duplicate the experiment with a larger budget.';
    await this.db.transaction(async (tx) => {
      const [experiment] = await tx
        .select({ status: experiments.status, cancelRequestedAt: experiments.cancelRequestedAt })
        .from(experiments)
        .where(eq(experiments.id, id))
        .for('update');
      if (!experiment) throw new NotFoundException(`Experiment "${id}" not found`);
      if (experiment.cancelRequestedAt) throw new ConflictException('The experiment was cancelled');
      if (experiment.status === 'stopped_budget') throw new ConflictException(budgetMessage);

      // Leave unaffordable attempts errored rather than replacing their failure with a
      // budget cancellation. The worker checks again against in-flight reservations.
      const errored = and(
        eq(runs.experimentId, id),
        eq(runs.status, 'finished'),
        eq(runs.outcome, 'errored'),
      );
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
        .from(experiments)
        .where(and(errored, eq(experiments.id, id), fitsRunBudget(runs.arm)))
        .returning({ id: runs.id });
      if (!requeued.length) {
        const [unaffordable] = await tx.select({ id: runs.id }).from(runs).where(errored).limit(1);
        if (unaffordable) throw new ConflictException(budgetMessage);
        return;
      }
      await tx
        .update(experiments)
        .set({ status: 'running', finishedAt: null })
        .where(eq(experiments.id, id));
    });
    return this.get(id);
  }
}
