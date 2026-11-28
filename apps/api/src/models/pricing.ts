/**
 * Prices token usage from a rate card. Pure functions, so the spend gate, the stored run cost
 * and the tests agree on every number (DESIGN.md §17).
 */
import type { ModelPricing, RateCard, Usage } from '@agent-evals/contracts';

/** The counters pricing needs, cumulative for an attempt (as the runner reports them). */
export type TokenCounts = Pick<
  Usage,
  'apiCalls' | 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens'
>;

const FIELDS = [
  'apiCalls',
  'inputTokens',
  'outputTokens',
  'cacheReadTokens',
  'cacheWriteTokens',
] as const satisfies readonly (keyof TokenCounts)[];

const ZERO: TokenCounts = {
  apiCalls: 0,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

/**
 * Turns cumulative snapshots (one per `model.call` event, then the run's final usage) into what
 * each step added. A step is usually one model call; it is more when Hermes retried within the
 * step. Counters never go down within an attempt, so a decrease is clamped to zero.
 */
export function stepUsages(snapshots: readonly TokenCounts[]): TokenCounts[] {
  const steps: TokenCounts[] = [];
  let previous = ZERO;
  for (const snapshot of snapshots) {
    const step = { ...ZERO };
    for (const field of FIELDS) step[field] = Math.max(0, snapshot[field] - previous[field]);
    if (FIELDS.some((field) => step[field] > 0)) steps.push(step);
    previous = snapshot;
  }
  return steps;
}

/** Prompt size of one call in a step: uncached input plus cache reads and writes. */
function promptTokensPerCall(step: TokenCounts): number {
  return (
    (step.inputTokens + step.cacheReadTokens + step.cacheWriteTokens) / Math.max(1, step.apiCalls)
  );
}

/**
 * The card a step is billed at: the long-context card when its calls' prompts are longer than
 * the threshold. A step that holds several calls is judged by their average prompt.
 */
export function rateCardFor(pricing: ModelPricing, step: TokenCounts): RateCard {
  const long = pricing.longContext;
  return long && promptTokensPerCall(step) > long.aboveInputTokens ? long : pricing;
}

export function costAtCardUsd(card: RateCard, tokens: TokenCounts): number {
  return (
    (tokens.inputTokens * card.inputPerMillion +
      tokens.cacheReadTokens * card.cacheReadPerMillion +
      tokens.cacheWriteTokens * card.cacheWritePerMillion +
      tokens.outputTokens * card.outputPerMillion) /
    1e6
  );
}

/** What an attempt's usage costs, each step at its own rate card. */
export function usageCostUsd(pricing: ModelPricing, snapshots: readonly TokenCounts[]): number {
  return stepUsages(snapshots).reduce(
    (sum, step) => sum + costAtCardUsd(rateCardFor(pricing, step), step),
    0,
  );
}
