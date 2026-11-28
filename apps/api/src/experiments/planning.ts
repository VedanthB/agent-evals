/**
 * Planning numbers shown before an experiment runs, when no data exists yet. The report
 * recomputes these from the observed spread once runs finish (packages/stats).
 */
import { minimumDetectableEffect } from '@agent-evals/stats';

/**
 * Typical standard deviation of per-task pass-rate differences between two configs, used
 * only for planning. Differences are bounded in [-1, 1]; 0.35 corresponds to a change that
 * moves some tasks a lot and leaves most alone, which is what the sample suites see.
 */
export const PLANNING_SD_OF_DIFFERENCES = 0.35;

/**
 * Smallest mean difference (as a fraction, 0.2 = 20 points) that the verdict's paired t-test
 * on `tasks` tasks detects with 80% power at the planning spread. Null below 2 tasks.
 * Uses the same function as the report, so the estimate and the report never disagree.
 */
export function typicalDetectableEffect(tasks: number): number | null {
  return minimumDetectableEffect(PLANNING_SD_OF_DIFFERENCES, tasks);
}
