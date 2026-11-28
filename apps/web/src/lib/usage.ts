/**
 * Token counts as people read them. Hermes reports uncached input separately from prompt-cache
 * reads and writes, so a cached run would otherwise look like it sent a handful of tokens.
 */
import type { Usage } from '@agent-evals/contracts';

type TokenCounts = Pick<
  Usage,
  'apiCalls' | 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens'
>;

/** Everything the model read: uncached input plus prompt-cache reads and writes. */
export function promptTokens(usage: TokenCounts): number {
  return usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
}

/** What one step added to cumulative counts; `previous` is null for the first step. */
export function usageStep(usage: TokenCounts, previous: TokenCounts | null) {
  return {
    calls: usage.apiCalls - (previous?.apiCalls ?? 0),
    input: promptTokens(usage) - (previous ? promptTokens(previous) : 0),
    cached: usage.cacheReadTokens - (previous?.cacheReadTokens ?? 0),
    output: usage.outputTokens - (previous?.outputTokens ?? 0),
  };
}
