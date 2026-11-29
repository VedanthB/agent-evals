import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ModelPricing } from '@agent-evals/contracts';
import { loadAppConfig } from '../config/app-config.js';
import { ModelsService } from './models.service.js';
import { ANTHROPIC_MODELS } from './anthropic-models.js';
import { rateCardFor, stepUsages, usageCostUsd, type TokenCounts } from './pricing.js';

const counts = (overrides: Partial<TokenCounts>): TokenCounts => ({
  apiCalls: 1,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  ...overrides,
});

const pricingOf = (id: string): ModelPricing => {
  const model = ANTHROPIC_MODELS.find((candidate) => candidate.id === id);
  if (!model) throw new Error(`no ${id}`);
  return model.pricing;
};

describe('stepUsages', () => {
  it('turns cumulative snapshots into what each step added', () => {
    const steps = stepUsages([
      counts({ apiCalls: 1, inputTokens: 10_000, outputTokens: 200 }),
      counts({ apiCalls: 2, inputTokens: 12_000, outputTokens: 500, cacheReadTokens: 9_000 }),
    ]);
    expect(steps).toEqual([
      counts({ apiCalls: 1, inputTokens: 10_000, outputTokens: 200 }),
      counts({ apiCalls: 1, inputTokens: 2_000, outputTokens: 300, cacheReadTokens: 9_000 }),
    ]);
  });

  it('skips repeated snapshots and never reports negative usage', () => {
    const first = counts({ inputTokens: 5_000 });
    expect(stepUsages([first, first, counts({ inputTokens: 4_000 })])).toEqual([first]);
  });
});

describe('usageCostUsd', () => {
  const haiku = pricingOf('claude-haiku-5-5');

  it('prices uncached input, cache reads, five-minute cache writes and output', () => {
    // 10K in at $0.10, 20K cache reads at $0.01, 8K cache writes at $0.125, 1K out at $0.50.
    const cost = usageCostUsd(haiku, [
      counts({
        inputTokens: 10_000,
        cacheReadTokens: 20_000,
        cacheWriteTokens: 8_000,
        outputTokens: 1_000,
      }),
    ]);
    expect(cost).toBeCloseTo(0.001 + 0.0002 + 0.001 + 0.0005, 9);
  });

  it('bills a call whose prompt passes 100K tokens at Haiku 5.5’s long-context rate', () => {
    const short = counts({ inputTokens: 60_000, cacheReadTokens: 40_000, outputTokens: 1_000 });
    const long = counts({ inputTokens: 60_000, cacheReadTokens: 40_001, outputTokens: 1_000 });
    expect(rateCardFor(haiku, short)).not.toHaveProperty('aboveInputTokens');
    expect(rateCardFor(haiku, long)).toHaveProperty('aboveInputTokens', 100_000);
    // Five times the price at every token type.
    expect(usageCostUsd(haiku, [long]) / usageCostUsd(haiku, [short])).toBeCloseTo(5, 3);
  });

  it('prices each step on its own, so one long call does not reprice the rest', () => {
    const snapshots = [
      counts({ apiCalls: 1, inputTokens: 50_000, outputTokens: 1_000 }),
      counts({ apiCalls: 2, inputTokens: 200_000, outputTokens: 2_000 }),
    ];
    // Step 1: 50K in, 1K out at the base card; step 2: 150K in, 1K out at the long card.
    expect(usageCostUsd(haiku, snapshots)).toBeCloseTo(0.0055 + 0.0775, 9);
  });

  it('judges a step that holds several calls by their average prompt', () => {
    const step = counts({ apiCalls: 2, inputTokens: 150_000 });
    expect(rateCardFor(haiku, step)).not.toHaveProperty('aboveInputTokens');
  });

  it('has one rate card for models without a long-context price', () => {
    const sonnet = pricingOf('claude-sonnet-5-5');
    const huge = counts({ inputTokens: 500_000, outputTokens: 3_000 });
    expect(usageCostUsd(sonnet, [huge])).toBeCloseTo(1 + 0.03, 9);
  });
});

describe('the Anthropic price table', () => {
  it('matches the planning figures in docs/DESIGN.md', () => {
    const planningRun = [counts({ apiCalls: 6, inputTokens: 120_000, outputTokens: 3_000 })];
    expect(usageCostUsd(pricingOf('claude-haiku-5-5'), planningRun)).toBeCloseTo(0.0135, 9);
    expect(usageCostUsd(pricingOf('claude-sonnet-5-5'), planningRun)).toBeCloseTo(0.27, 9);
  });

  it('charges five-minute cache writes at 1.25× input on every card', () => {
    for (const model of ANTHROPIC_MODELS) {
      const cards = [
        model.pricing,
        ...(model.pricing.longContext ? [model.pricing.longContext] : []),
      ];
      for (const card of cards)
        expect(card.cacheWritePerMillion).toBeCloseTo(card.inputPerMillion * 1.25, 9);
    }
  });
});

describe('OpenRouter planning prices', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps explicitly free models and excludes models without two valid base rates', async () => {
    const makeModel = (id: string, pricing: Record<string, string>) => ({
      id,
      supported_parameters: ['tools'],
      pricing,
    });
    const upstream = [
      makeModel('test/free', { prompt: '0', completion: '0' }),
      makeModel('test/paid', { prompt: '0.000001', completion: '0.000002' }),
      makeModel('test/missing', { completion: '0.000002' }),
      makeModel('test/invalid', { prompt: '0', completion: 'unknown' }),
      makeModel('test/negative', { prompt: '-0.000001', completion: '0' }),
    ];
    vi.stubGlobal('fetch', async () => Response.json({ data: upstream }));
    const models = new ModelsService(loadAppConfig({ DATABASE_URL: 'test-only' }));
    expect(await models.estimatedRunCostUsd('test/free', 'openrouter')).toBe(0);
    expect(await models.estimatedRunCostUsd('test/paid', 'openrouter')).toBeCloseTo(0.126, 9);
    for (const model of ['test/missing', 'test/invalid', 'test/negative']) {
      expect(await models.estimatedRunCostUsd(model, 'openrouter')).toBeNull();
    }
  });
});
