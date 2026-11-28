/**
 * Planning numbers shown before an experiment runs, when no data exists yet. The report
 * recomputes these from the observed spread once runs finish (packages/stats).
 */

/**
 * Typical standard deviation of per-task pass-rate differences between two configs, used
 * only for planning. Differences are bounded in [-1, 1]; 0.35 corresponds to a change that
 * moves some tasks a lot and leaves most alone, which is what the sample suites see.
 */
export const PLANNING_SD_OF_DIFFERENCES = 0.35;

/** Normal quantiles for a two-sided 5% test at 80% power. */
const Z_ALPHA = 1.959964;
const Z_POWER = 0.841621;

/**
 * Smallest mean difference (as a fraction, 0.2 = 20 points) a paired design with `tasks`
 * tasks detects with 80% power, using the normal approximation. Null below 2 tasks.
 */
export function minimumDetectableEffect(
  tasks: number,
  sd = PLANNING_SD_OF_DIFFERENCES,
): number | null {
  if (tasks < 2) return null;
  return ((Z_ALPHA + Z_POWER) * sd) / Math.sqrt(tasks);
}
