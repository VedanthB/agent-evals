import { readFileSync } from 'node:fs';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ModelInfo, ModelProvider } from '@agent-evals/contracts';
import { MOCK_MODEL_ID } from '../mock-model/mock-model-server.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { ANTHROPIC_MODELS } from './anthropic-models.js';
import { usageCostUsd } from './pricing.js';

export type { ModelInfo } from '@agent-evals/contracts';

interface OpenRouterModel {
  id: string;
  name?: string;
  context_length?: number;
  supported_parameters?: string[];
  pricing?: {
    prompt?: string;
    completion?: string;
    input_cache_read?: string;
    input_cache_write?: string;
  };
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;

/**
 * Token profile used to estimate a run's cost before anything has been measured
 * (DESIGN.md §17): six model calls carrying Hermes's system prompt, about 120k input and
 * 3k output tokens in total, with no prompt-cache savings.
 */
export const DEFAULT_RUN_TOKENS = { calls: 6, input: 120_000, output: 3_000 };

const MOCK_MODEL: ModelInfo = {
  id: MOCK_MODEL_ID,
  name: 'Mock model (offline, scripted)',
  provider: 'mock',
  contextLength: 200_000,
  supportsTools: true,
  pricing: {
    inputPerMillion: 0,
    outputPerMillion: 0,
    cacheReadPerMillion: 0,
    cacheWritePerMillion: 0,
  },
};

function perMillion(value: string | undefined): number | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const converted = Number(value) * 1_000_000;
  return Number.isFinite(converted) && converted >= 0 ? converted : null;
}

/**
 * Every model a config can use: the offline mock, the Claude models (Anthropic's list prices,
 * bundled), and OpenRouter's public model list (no key needed), cached for six hours, with a
 * bundled snapshot when the network is unavailable. Listing models costs nothing.
 */
@Injectable()
export class ModelsService {
  private readonly logger = new Logger(ModelsService.name);
  private cache: { models: ModelInfo[]; fetchedAt: number } | null = null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async list(): Promise<ModelInfo[]> {
    if (this.cache && Date.now() - this.cache.fetchedAt < CACHE_TTL_MS) return this.cache.models;
    const openRouter = (await this.fetchOpenRouter()) ?? this.snapshot();
    this.cache = {
      models: [MOCK_MODEL, ...ANTHROPIC_MODELS, ...openRouter],
      fetchedAt: Date.now(),
    };
    return this.cache.models;
  }

  /** The model `id` names at `provider`; ids are unique across providers, so it is optional. */
  async get(id: string, provider?: ModelProvider): Promise<ModelInfo | undefined> {
    return (await this.list()).find(
      (model) => model.id === id && (provider === undefined || model.provider === provider),
    );
  }

  /** Planning cost of one run with the default token profile; 0 for the mock. */
  async estimatedRunCostUsd(id: string, provider?: ModelProvider): Promise<number | null> {
    const model = await this.get(id, provider);
    if (!model) return null;
    return usageCostUsd(model.pricing, [
      {
        apiCalls: DEFAULT_RUN_TOKENS.calls,
        inputTokens: DEFAULT_RUN_TOKENS.input,
        outputTokens: DEFAULT_RUN_TOKENS.output,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      },
    ]);
  }

  private async fetchOpenRouter(): Promise<ModelInfo[] | null> {
    try {
      const response = await fetch(`${this.config.OPENROUTER_BASE_URL}/models`, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as { data?: OpenRouterModel[] };
      return (body.data ?? [])
        .filter((model) => (model.supported_parameters ?? []).includes('tools'))
        .flatMap((model): ModelInfo[] => {
          const inputPerMillion = perMillion(model.pricing?.prompt);
          const outputPerMillion = perMillion(model.pricing?.completion);
          if (inputPerMillion === null || outputPerMillion === null) return [];
          return [
            {
              id: model.id,
              name: model.name ?? model.id,
              provider: 'openrouter',
              contextLength: model.context_length ?? 0,
              supportsTools: true,
              pricing: {
                inputPerMillion,
                outputPerMillion,
                cacheReadPerMillion: perMillion(model.pricing?.input_cache_read) ?? 0,
                cacheWritePerMillion: perMillion(model.pricing?.input_cache_write) ?? 0,
              },
            },
          ];
        });
    } catch (error) {
      this.logger.warn(
        `OpenRouter model list unavailable, using the bundled snapshot: ${String(error)}`,
      );
      return null;
    }
  }

  private snapshot(): ModelInfo[] {
    const file = new URL('./openrouter-models.snapshot.json', import.meta.url);
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as {
      models: (Omit<ModelInfo, 'provider' | 'pricing'> & {
        pricing: Omit<ModelInfo['pricing'], 'cacheWritePerMillion'> & {
          cacheWritePerMillion?: number;
        };
      })[];
    };
    return parsed.models.map((model) => ({
      ...model,
      provider: 'openrouter' as const,
      pricing: { ...model.pricing, cacheWritePerMillion: model.pricing.cacheWritePerMillion ?? 0 },
    }));
  }
}
