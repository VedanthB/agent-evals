/**
 * Every database write the worker makes for a run goes through here, and every one is
 * fenced: it first locks the run row and checks that the worker still holds the lease
 * token it was given at claim time. A worker whose lease expired (paused, partitioned,
 * slow) therefore cannot overwrite the attempt that replaced it (DESIGN.md §7).
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { RunOutcome, TreatmentCheck, Usage } from '@agent-evals/contracts';
import type { Database } from '../database/database.module.js';
import { checkResults, experiments, runArtifacts, runEvents, runs } from '../database/schema.js';
import { fitsRunBudget, runEstimate } from '../experiments/run-budget.js';
import type { CheckOutcome } from '../scoring/checks.js';

export const MAX_ATTEMPTS = 3;
export const LEASE_SECONDS = 60;
/**
 * Heartbeats extend the lease and bring a cancel request back to the run, so they are far more
 * frequent than the lease needs: a cancel takes effect within seconds.
 */
export const HEARTBEAT_MS = 5_000;

export class LeaseLostError extends Error {
  constructor(runId: string) {
    super(`Lease lost for run ${runId}`);
  }
}

export type ClaimedRun = {
  id: string;
  experimentId: string;
  arm: 'baseline' | 'candidate';
  taskId: string;
  trial: number;
  attempt: number;
  leaseToken: string;
};

export interface StoredEvent {
  seq: number;
  ts: number;
  type: string;
  payload: Record<string, unknown>;
}

export interface RunCompletion {
  outcome: RunOutcome;
  score: number | null;
  exitReason: string | null;
  errorKind: string | null;
  errorMessage: string | null;
  finalResponse: string | null;
  usage: Usage | null;
  costUsd: number | null;
  costStatus: string | null;
  durationMs: number;
  turns: number | null;
  toolCalls: number | null;
  systemPromptSha256: string | null;
  treatment: TreatmentCheck | null;
  checks: (CheckOutcome & { scorerVersion: string })[];
  artifacts: { kind: 'workspace' | 'messages' | 'log'; content: unknown }[];
}

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

const activeExperiment = sql`${experiments.status} IN ('queued', 'running')`;
const readyRun = sql`
  r.experiment_id = ${experiments.id} AND r.status = 'queued'
  AND (r.not_before IS NULL OR r.not_before <= now())
`;
const reservedCost = sql`(
  SELECT coalesce(sum(${runEstimate(sql`inflight.arm`)}), 0)
  FROM runs inflight
  WHERE inflight.experiment_id = ${experiments.id} AND inflight.status = 'running'
)`;
const affordableReadyRun = sql`${readyRun} AND ${fitsRunBudget(sql`r.arm`, reservedCost)}`;
const hasQueuedRuns = sql`EXISTS (
  SELECT 1 FROM runs r WHERE r.experiment_id = ${experiments.id} AND r.status = 'queued'
)`;
const readyToFinish = sql`
  ${activeExperiment}
  AND NOT EXISTS (
    SELECT 1 FROM runs r WHERE r.experiment_id = ${experiments.id} AND r.status = 'running'
  )
  AND (
    NOT ${hasQueuedRuns}
    OR (
      ${experiments.cancelRequestedAt} IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM runs r
        WHERE r.experiment_id = ${experiments.id} AND r.status = 'queued'
          AND ${fitsRunBudget(sql`r.arm`)}
      )
    )
  )
`;

export class RunStore {
  constructor(private readonly db: Database) {}

  /**
   * Claims the next ready run whose estimate fits. Reserve the estimates of attempts in
   * flight before admitting new ones. Actual spend is charged when attempts finish.
   */
  async claim(workerId: string): Promise<ClaimedRun | null> {
    return this.db.transaction(async (tx) => {
      const {
        rows: [selected],
      } = await tx.execute<{ id: string }>(sql`
        SELECT ${experiments.id} FROM experiments
        WHERE ${activeExperiment} AND ${experiments.cancelRequestedAt} IS NULL
          AND EXISTS (SELECT 1 FROM runs r WHERE ${affordableReadyRun})
        ORDER BY ${experiments.createdAt}
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      `);
      if (!selected) return null;

      // Use a fresh statement snapshot after locking the experiment so concurrent claims
      // and completed charges are visible before we calculate the reservation.
      const {
        rows: [row],
      } = await tx.execute<ClaimedRun>(sql`
        WITH candidate AS (
          SELECT r.id FROM runs r
          JOIN experiments ON ${experiments.id} = r.experiment_id
          WHERE ${experiments.id} = ${selected.id}
            AND ${activeExperiment} AND ${experiments.cancelRequestedAt} IS NULL
            AND ${affordableReadyRun}
          ORDER BY r.queue_order
          LIMIT 1
          FOR UPDATE OF r SKIP LOCKED
        )
        UPDATE runs
        SET status = 'running',
            attempt = runs.attempt + 1,
            lease_token = gen_random_uuid(),
            lease_expires_at = now() + make_interval(secs => ${LEASE_SECONDS}),
            worker_id = ${workerId},
            started_at = now(),
            finished_at = NULL,
            not_before = NULL
        FROM candidate
        WHERE runs.id = candidate.id
        RETURNING runs.id, runs.experiment_id AS "experimentId", runs.arm, runs.task_id AS "taskId",
                  runs.trial, runs.attempt, runs.lease_token AS "leaseToken"
      `);
      if (!row) return null;
      await tx
        .update(experiments)
        .set({ status: 'running', startedAt: sql`coalesce(${experiments.startedAt}, now())` })
        .where(and(eq(experiments.id, row.experimentId), eq(experiments.status, 'queued')));
      return row;
    });
  }

  /** Locks the run if, and only if, this worker still holds its lease. */
  private async lockOwned(tx: Tx, run: ClaimedRun): Promise<void> {
    const rows = await tx
      .select({ id: runs.id })
      .from(runs)
      .where(
        and(eq(runs.id, run.id), eq(runs.leaseToken, run.leaseToken), eq(runs.status, 'running')),
      )
      .for('update');
    if (rows.length === 0) throw new LeaseLostError(run.id);
  }

  /** Extends the lease. Reports whether the experiment was cancelled meanwhile. */
  async heartbeat(run: ClaimedRun): Promise<{ cancelRequested: boolean }> {
    const rows = await this.db.execute<{ cancel_requested: boolean }>(sql`
      UPDATE runs
      SET lease_expires_at = now() + make_interval(secs => ${LEASE_SECONDS})
      FROM experiments e
      WHERE runs.id = ${run.id} AND runs.lease_token = ${run.leaseToken}
        AND runs.status = 'running' AND e.id = runs.experiment_id
      RETURNING e.cancel_requested_at IS NOT NULL AS cancel_requested
    `);
    const row = rows.rows[0];
    if (!row) throw new LeaseLostError(run.id);
    return { cancelRequested: row.cancel_requested };
  }

  async appendEvents(run: ClaimedRun, events: StoredEvent[]): Promise<void> {
    if (events.length === 0) return;
    await this.db.transaction(async (tx) => {
      await this.lockOwned(tx, run);
      await tx
        .insert(runEvents)
        .values(
          events.map((event) => ({
            runId: run.id,
            attempt: run.attempt,
            seq: event.seq,
            ts: new Date(event.ts),
            type: event.type,
            payload: event.payload,
          })),
        )
        .onConflictDoNothing();
    });
  }

  /** Records the final result, its checks and artifacts, and charges the experiment. */
  async complete(run: ClaimedRun, completion: RunCompletion): Promise<void> {
    await this.db.transaction(async (tx) => {
      await this.lockOwned(tx, run);
      if (completion.checks.length) {
        await tx.insert(checkResults).values(
          completion.checks.map((check) => ({
            runId: run.id,
            attempt: run.attempt,
            checkId: check.checkId,
            type: check.type,
            required: check.required,
            weight: check.weight,
            passed: check.passed,
            score: check.score,
            evidence: check.evidence,
            scorerVersion: check.scorerVersion,
            durationMs: check.durationMs,
          })),
        );
      }
      for (const artifact of completion.artifacts) {
        const content = artifact.content ?? null;
        await tx
          .insert(runArtifacts)
          .values({
            runId: run.id,
            attempt: run.attempt,
            kind: artifact.kind,
            sizeBytes: Buffer.byteLength(JSON.stringify(content)),
            content,
          })
          .onConflictDoNothing();
      }
      await tx
        .update(runs)
        .set({
          status: 'finished',
          outcome: completion.outcome,
          score: completion.score,
          exitReason: completion.exitReason,
          errorKind: completion.errorKind,
          errorMessage: completion.errorMessage,
          finalResponse: completion.finalResponse,
          usage: completion.usage,
          costUsd: completion.costUsd,
          costStatus: completion.costStatus,
          durationMs: completion.durationMs,
          turns: completion.turns,
          toolCalls: completion.toolCalls,
          systemPromptSha256: completion.systemPromptSha256,
          treatment: completion.treatment,
          leaseToken: null,
          leaseExpiresAt: null,
          finishedAt: new Date(),
        })
        .where(eq(runs.id, run.id));
      if (completion.costUsd) {
        await tx
          .update(experiments)
          .set({ spentUsd: sql`${experiments.spentUsd} + ${completion.costUsd}` })
          .where(eq(experiments.id, run.experimentId));
      }
    });
  }

  /** Puts the run back in the queue after an infrastructure failure, with backoff. */
  async requeue(
    run: ClaimedRun,
    errorKind: string,
    message: string,
    costUsd: number | null,
  ): Promise<void> {
    const backoffSeconds = 5 * 2 ** (run.attempt - 1);
    await this.db.transaction(async (tx) => {
      await this.lockOwned(tx, run);
      await tx
        .update(runs)
        .set({
          status: 'queued',
          leaseToken: null,
          leaseExpiresAt: null,
          workerId: null,
          errorKind,
          errorMessage: message,
          notBefore: sql`now() + make_interval(secs => ${backoffSeconds})`,
        })
        .where(eq(runs.id, run.id));
      if (costUsd) {
        await tx
          .update(experiments)
          .set({ spentUsd: sql`${experiments.spentUsd} + ${costUsd}` })
          .where(eq(experiments.id, run.experimentId));
      }
    });
  }

  /**
   * Returns a run this worker gave up for its own reasons (shutdown) without an outcome,
   * charging what the abandoned attempt already spent.
   */
  async release(run: ClaimedRun, costUsd: number | null): Promise<void> {
    await this.db.transaction(async (tx) => {
      await this.lockOwned(tx, run);
      await tx
        .update(runs)
        .set({ status: 'queued', leaseToken: null, leaseExpiresAt: null, workerId: null })
        .where(eq(runs.id, run.id));
      if (costUsd) {
        await tx
          .update(experiments)
          .set({ spentUsd: sql`${experiments.spentUsd} + ${costUsd}` })
          .where(eq(experiments.id, run.experimentId));
      }
    });
  }

  /**
   * Charges an attempt whose lease was lost. Not fenced: the money was spent whoever owns the
   * run now, and leaving it out would let the experiment pass its budget.
   */
  async chargeAbandoned(run: ClaimedRun, costUsd: number | null): Promise<void> {
    if (!costUsd) return;
    await this.db
      .update(experiments)
      .set({ spentUsd: sql`${experiments.spentUsd} + ${costUsd}` })
      .where(eq(experiments.id, run.experimentId));
  }

  /**
   * Housekeeping, run periodically by every worker:
   * - expired leases go back to the queue, or end as errored after the last attempt;
   * - queued runs of cancelled experiments end as cancelled;
   * - experiments with queued work but no budget left stop;
   * - experiments with no work left finish.
   */
  async housekeep(): Promise<void> {
    await this.db.execute(sql`
      UPDATE runs SET status = 'queued', lease_token = NULL, lease_expires_at = NULL, worker_id = NULL,
             error_kind = 'lease_expired', error_message = 'The worker stopped renewing its lease',
             not_before = now() + interval '5 seconds'
      WHERE status = 'running' AND lease_expires_at < now() AND attempt < ${MAX_ATTEMPTS}
    `);
    await this.db.execute(sql`
      UPDATE runs SET status = 'finished', outcome = 'errored', lease_token = NULL, lease_expires_at = NULL,
             error_kind = 'lease_expired', error_message = 'The worker stopped renewing its lease', finished_at = now()
      WHERE status = 'running' AND lease_expires_at < now() AND attempt >= ${MAX_ATTEMPTS}
    `);
    await this.db.execute(sql`
      UPDATE runs SET status = 'finished', outcome = 'cancelled', finished_at = now()
      FROM experiments e
      WHERE runs.experiment_id = e.id AND e.cancel_requested_at IS NOT NULL AND runs.status = 'queued'
    `);
    await this.db.transaction(async (tx) => {
      const finishing = await tx
        .select({ id: experiments.id })
        .from(experiments)
        .where(readyToFinish)
        .for('update', { skipLocked: true });
      if (!finishing.length) return;

      // Check again after acquiring the same lock claims and manual retries use. A backed-off
      // run that still fits the budget keeps its experiment open until it can be claimed.
      await tx.execute(sql`
        WITH finished AS (
          UPDATE experiments
          SET status = CASE WHEN ${experiments.cancelRequestedAt} IS NOT NULL THEN 'cancelled'::experiment_status
                            WHEN ${hasQueuedRuns} THEN 'stopped_budget'::experiment_status
                            ELSE 'completed'::experiment_status END,
              finished_at = now()
          WHERE ${inArray(
            experiments.id,
            finishing.map(({ id }) => id),
          )}
            AND ${readyToFinish}
          RETURNING ${experiments.id}, ${experiments.status}
        )
        UPDATE runs SET status = 'finished', outcome = 'cancelled', error_kind = 'budget',
               error_message = 'Not run: the experiment reached its budget', finished_at = now()
        FROM finished
        WHERE runs.experiment_id = finished.id AND runs.status = 'queued'
          AND finished.status = 'stopped_budget'
      `);
    });
  }

  async experimentSnapshot(experimentId: string) {
    const row = await this.db.query.experiments.findFirst({
      where: eq(experiments.id, experimentId),
      columns: { snapshot: true },
    });
    if (!row) throw new Error(`Experiment ${experimentId} disappeared`);
    return row.snapshot;
  }
}
