/** Maps a runs row to the RunSummary read model shared by experiment and run endpoints. */
import type { RunSummary } from '@agent-evals/contracts';
import type { runs } from '../database/schema.js';

/** `failedChecks` lists the latest attempt's failed check ids, required ones first. */
export function toRunSummary(
  row: typeof runs.$inferSelect,
  failedChecks: string[] = [],
): RunSummary {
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
