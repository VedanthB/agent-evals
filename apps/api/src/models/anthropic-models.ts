/**
 * The Claude models offered for provider `anthropic`, at Anthropic's list prices
 * (https://platform.claude.com/docs/en/about-claude/pricing, checked 2026-11-28).
 *
 * Hermes v0.23.4 has no prices for these models, so the platform prices Anthropic runs itself,
 * from this table. Five-minute cache writes cost 1.25× input; Hermes is pinned to the
 * five-minute cache (apps/api/src/runner/hermes-home.ts), so the one-hour rate never applies. Update the
 * table, and the date, when Anthropic changes a price.
 */
import type { ModelInfo, RateCard } from '@agent-evals/contracts';

export const ANTHROPIC_PRICES_CHECKED = '2026-11-28';

const round6 = (value: number) => Math.round(value * 1e6) / 1e6;

function card(input: number, output: number, cacheRead: number): RateCard {
  return {
    inputPerMillion: input,
    outputPerMillion: output,
    cacheReadPerMillion: cacheRead,
    cacheWritePerMillion: round6(input * 1.25),
  };
}

export const ANTHROPIC_MODELS: readonly ModelInfo[] = [
  {
    id: 'claude-haiku-5-5',
    name: 'Claude Haiku 5.5',
    provider: 'anthropic',
    contextLength: 1_000_000,
    supportsTools: true,
    // Two rate cards, chosen per call by prompt length: above 100K tokens everything costs 5×.
    pricing: {
      ...card(0.1, 0.5, 0.01),
      longContext: { ...card(0.5, 2.5, 0.05), aboveInputTokens: 100_000 },
    },
  },
  {
    id: 'claude-sonnet-5-5',
    name: 'Claude Sonnet 5.5',
    provider: 'anthropic',
    contextLength: 1_000_000,
    supportsTools: true,
    pricing: card(2, 10, 0.1),
  },
  {
    id: 'claude-opus-5-5',
    name: 'Claude Opus 5.5',
    provider: 'anthropic',
    contextLength: 1_000_000,
    supportsTools: true,
    pricing: card(4, 20, 0.2),
  },
];
