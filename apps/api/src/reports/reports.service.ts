/**
 * Builds an experiment's report from its stored runs, on request (DESIGN.md §8, §11).
 * Nothing here is cached: the report can never drift from the runs it summarizes.
 */
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type {
  Arm,
  CheckPassRate,
  ExperimentReport,
  ExperimentSnapshot,
} from '@agent-evals/contracts';
import { DATABASE, type Database } from '../database/database.module.js';
import { checkResults, runEvents, runs } from '../database/schema.js';
import { ExperimentsService } from '../experiments/experiments.service.js';
import { buildExperimentReport, type ReportRun } from './build-report.js';

type RunRow = ReportRun & { attempt: number };
const ARMS: Arm[] = ['baseline', 'candidate'];

@Injectable()
export class ReportsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly experiments: ExperimentsService,
  ) {}

  async report(experimentId: string): Promise<ExperimentReport> {
    const experiment = await this.experiments.get(experimentId);
    const [snapshot, rows] = await Promise.all([
      this.experiments.snapshotOf(experimentId),
      this.db
        .select({
          id: runs.id,
          taskId: runs.taskId,
          arm: runs.arm,
          trial: runs.trial,
          attempt: runs.attempt,
          status: runs.status,
          outcome: runs.outcome,
          score: runs.score,
          costUsd: runs.costUsd,
          durationMs: runs.durationMs,
          turns: runs.turns,
          toolCalls: runs.toolCalls,
          usage: runs.usage,
        })
        .from(runs)
        .where(eq(runs.experimentId, experimentId)),
    ]);
    const judged = rows.filter(
      (row) => row.status === 'finished' && (row.outcome === 'passed' || row.outcome === 'failed'),
    );
    const [skillUptake, checkPassRates] = await Promise.all([
      this.skillUptake(judged, snapshot),
      this.checkPassRates(judged),
    ]);

    return buildExperimentReport({ experiment, snapshot, rows, skillUptake, checkPassRates });
  }

  /** Share of each arm's runs in which the agent loaded a skill it had installed. */
  private async skillUptake(judged: RunRow[], snapshot: ExperimentSnapshot) {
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
    if (!judged.length || ARMS.every((arm) => !result[arm].installed.length)) return result;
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
            judged.map((row) => row.id),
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
      const armRuns = judged.filter((row) => row.arm === arm);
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
  private async checkPassRates(judged: RunRow[]): Promise<CheckPassRate[]> {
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
    const byCheck = new Map<string, CheckPassRate>();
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
