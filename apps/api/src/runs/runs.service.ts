import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray } from 'drizzle-orm';
import type { RunDetail, RunOutcome, RunSummary } from '@agent-evals/contracts';
import { DATABASE, type Database } from '../database/database.module.js';
import { checkResults, runArtifacts, runEvents, runs } from '../database/schema.js';
import { toRunSummary } from '../experiments/experiments.service.js';

const MAX_EVENTS_PER_PAGE = 500;

@Injectable()
export class RunsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  private async row(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BadRequestException('Invalid run id');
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

  /** Trace events after `afterSeq` for an attempt (the latest one by default). */
  async events(id: string, afterSeq: number, attempt?: number) {
    const row = await this.row(id);
    const selected = attempt ?? row.attempt;
    const events = await this.db
      .select({
        seq: runEvents.seq,
        ts: runEvents.ts,
        type: runEvents.type,
        payload: runEvents.payload,
      })
      .from(runEvents)
      .where(
        and(eq(runEvents.runId, id), eq(runEvents.attempt, selected), gt(runEvents.seq, afterSeq)),
      )
      .orderBy(asc(runEvents.seq))
      .limit(MAX_EVENTS_PER_PAGE);
    return { attempt: selected, status: row.status, events };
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
