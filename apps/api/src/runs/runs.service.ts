import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray } from 'drizzle-orm';
import type { RunDetail, RunEventsPage, RunOutcome, RunSummary } from '@agent-evals/contracts';
import { DATABASE, type Database } from '../database/database.module.js';
import { checkResults, runArtifacts, runEvents, runs } from '../database/schema.js';
import { toRunSummary } from './run-summary.js';

const MAX_EVENTS_PER_PAGE = 500;

@Injectable()
export class RunsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  private async row(id: string) {
    const row = await this.db.query.runs.findFirst({ where: eq(runs.id, id) });
    if (!row) throw new NotFoundException(`Run "${id}" not found`);
    return row;
  }

  /** The latest finished runs across all experiments, optionally of one outcome. */
  async recent(outcome: RunOutcome | undefined, limit: number): Promise<RunSummary[]> {
    const rows = await this.db
      .select()
      .from(runs)
      .where(and(eq(runs.status, 'finished'), outcome ? eq(runs.outcome, outcome) : undefined))
      .orderBy(desc(runs.finishedAt))
      .limit(limit);
    if (rows.length === 0) return [];
    const failures = await this.db
      .select({
        runId: checkResults.runId,
        attempt: checkResults.attempt,
        checkId: checkResults.checkId,
      })
      .from(checkResults)
      .where(
        and(
          inArray(
            checkResults.runId,
            rows.map((row) => row.id),
          ),
          eq(checkResults.passed, false),
        ),
      )
      .orderBy(desc(checkResults.required), asc(checkResults.id));
    const attemptOf = new Map(rows.map((row) => [row.id, row.attempt]));
    const failed = new Map<string, string[]>();
    for (const failure of failures) {
      if (failure.attempt !== attemptOf.get(failure.runId)) continue;
      failed.set(failure.runId, [...(failed.get(failure.runId) ?? []), failure.checkId]);
    }
    return rows.map((row) => toRunSummary(row, failed.get(row.id)));
  }

  /** The run with the checks and artifact list of its latest attempt. */
  async get(id: string) {
    const row = await this.row(id);
    const checks = await this.db
      .select()
      .from(checkResults)
      .where(and(eq(checkResults.runId, id), eq(checkResults.attempt, row.attempt)))
      .orderBy(asc(checkResults.id));
    const failedChecks = checks
      .filter((check) => !check.passed)
      .sort((a, b) => Number(b.required) - Number(a.required))
      .map((check) => check.checkId);
    const detail: RunDetail = {
      ...toRunSummary(row, failedChecks),
      finalResponse: row.finalResponse,
      usage: row.usage,
      systemPromptSha256: row.systemPromptSha256,
      treatment: row.treatment,
    };
    const artifacts = await this.db
      .select({ kind: runArtifacts.kind, sizeBytes: runArtifacts.sizeBytes })
      .from(runArtifacts)
      .where(and(eq(runArtifacts.runId, id), eq(runArtifacts.attempt, row.attempt)));
    return { ...detail, checks, artifacts };
  }

  /**
   * Trace events of an attempt (the latest one by default) in the order they were stored, a
   * page at a time, after the position `after` from a previous page (0 for the start). The
   * position is the row id, not `seq`: protocol errors carry synthetic seqs far above the
   * real ones, which would make a seq cursor skip every real event stored after them.
   */
  async events(id: string, after: number, attempt?: number): Promise<RunEventsPage> {
    // The status is read first: if it says finished, every event of the attempt is already stored.
    const row = await this.row(id);
    const selected = attempt ?? row.attempt;
    const rows = await this.db
      .select({
        id: runEvents.id,
        seq: runEvents.seq,
        ts: runEvents.ts,
        type: runEvents.type,
        payload: runEvents.payload,
      })
      .from(runEvents)
      .where(and(eq(runEvents.runId, id), eq(runEvents.attempt, selected), gt(runEvents.id, after)))
      .orderBy(asc(runEvents.id))
      .limit(MAX_EVENTS_PER_PAGE + 1);
    const page = rows.slice(0, MAX_EVENTS_PER_PAGE);
    return {
      attempt: selected,
      status: row.status,
      events: page.map((event) => ({
        seq: event.seq,
        ts: event.ts.toISOString(),
        type: event.type,
        payload: event.payload,
      })),
      cursor: page.at(-1)?.id ?? after,
      hasMore: rows.length > MAX_EVENTS_PER_PAGE,
    };
  }

  async artifact(id: string, kind: 'workspace' | 'messages' | 'log', attempt?: number) {
    const row = await this.row(id);
    const artifact = await this.db.query.runArtifacts.findFirst({
      where: and(
        eq(runArtifacts.runId, id),
        eq(runArtifacts.attempt, attempt ?? row.attempt),
        eq(runArtifacts.kind, kind),
      ),
    });
    if (!artifact) throw new NotFoundException(`No ${kind} artifact for this run attempt`);
    return { kind, sizeBytes: artifact.sizeBytes, content: artifact.content };
  }
}
