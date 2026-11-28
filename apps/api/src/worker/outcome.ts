/**
 * Decides what a run's ending means before any check runs (DESIGN.md §6.3):
 * score it, retry it, or record it as errored. Infrastructure trouble must never count
 * as an agent failure, and an agent's own failure must never be hidden as an error.
 */
import type { RunResult, TreatmentCheck } from '@agent-evals/contracts';

export type Disposition =
  /** The agent finished or stopped for its own reasons: run the checks. */
  | { kind: 'score'; exitReason: string; errorKind: string | null }
  /** Could not be judged, but trying again may work. */
  | { kind: 'retry'; errorKind: string; message: string }
  /** Could not be judged, and retrying will not help. */
  | { kind: 'errored'; errorKind: string; message: string }
  | { kind: 'cancelled' };

/** Hermes failure reasons that point at the platform or the process, not the model. */
const INFRA_FAILURE = /^(session_persistence_failed|interpreter_shutdown|session_busy|loop_error)/;

export interface RunEnding {
  result: RunResult | null;
  treatment: TreatmentCheck | null;
  runnerError: string | null;
  protocolErrors: number;
  exitCode: number | null;
  timedOut: boolean;
  cancelled: boolean;
}

export function classifyEnding(ending: RunEnding): Disposition {
  if (ending.cancelled) return { kind: 'cancelled' };

  if (ending.treatment && !ending.treatment.ok) {
    return {
      kind: 'errored',
      errorKind: 'treatment_not_loaded',
      message: `The configuration's skill or memory did not reach the model: ${JSON.stringify(ending.treatment)}`,
    };
  }

  const { result } = ending;
  if (!result) {
    // The wall clock is a safety net; hitting it means the agent took too long, which is
    // the configuration's own failure. Its partial work is still scored.
    if (ending.timedOut)
      return { kind: 'score', exitReason: 'wall_clock_timeout', errorKind: 'timeout' };
    const detail =
      ending.runnerError ??
      (ending.protocolErrors > 0 ? 'malformed event stream' : `exit code ${ending.exitCode}`);
    return {
      kind: 'retry',
      errorKind: 'runner_failed',
      message: `The runner stopped without a result: ${detail}`,
    };
  }

  if (result.failed) {
    const reason = result.failureReason ?? result.exitReason ?? 'unknown';
    if (result.failureRetryable === true) {
      return { kind: 'retry', errorKind: 'provider_error', message: result.error ?? reason };
    }
    if (INFRA_FAILURE.test(reason))
      return { kind: 'retry', errorKind: 'hermes_error', message: result.error ?? reason };
    // Context overflow, content-policy blocks, malformed tool calls and similar are the
    // model's doing: they count against the configuration.
    return {
      kind: 'score',
      exitReason: result.exitReason ?? reason,
      errorKind: `agent_error:${reason}`,
    };
  }

  return {
    kind: 'score',
    exitReason: result.exitReason ?? (result.completed ? 'completed' : 'stopped'),
    errorKind: null,
  };
}
