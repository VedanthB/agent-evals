import { sql, type SQLWrapper } from 'drizzle-orm';
import { experiments } from '../database/schema.js';

/** SQL for the estimate of a run, with the saved average for older experiments. */
export function runEstimate(arm: SQLWrapper) {
  return sql`coalesce(
    case when ${arm} = 'baseline'
         then ${experiments.estimatedBaselineRunCostUsd}
         else ${experiments.estimatedCandidateRunCostUsd} end,
    ${experiments.estimatedRunCostUsd}
  )`;
}

/** The experiment row must be in scope. The reservation covers other running attempts. */
export function fitsRunBudget(arm: SQLWrapper, reserved: SQLWrapper = sql`0`) {
  // Compare at nanodollar precision so binary floating point cannot reject an exact fit.
  return sql`round((${experiments.spentUsd} + ${runEstimate(arm)} + ${reserved})::numeric, 9)
             <= round(${experiments.budgetUsd}::numeric, 9)`;
}
