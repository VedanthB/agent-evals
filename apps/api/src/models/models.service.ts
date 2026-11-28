import { readFileSync } from 'node:fs';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { MOCK_MODEL_ID } from '../mock-model/mock-model-server.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';

export interface ModelInfo {
  id: string;
  name: string;
  provider: 'openrouter' | 'mock';
  contextLength: number;
  supportsTools: boolean;
  pricing: { inputPerMillion: number; outputPerMillion: number; cacheReadPerMillion: number };
}

interface OpenRouterModel {
  id: string;
  name?: string;
  context_length?: number;
  supported_parameters?: string[];
  pricing?: { prompt?: string; completion?: string; input_cache_read?: string };
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;

/**
 * Token profile used to estimate a run's cost before anything has been measured
 * (DESIGN.md §17): six model calls carrying Hermes's system prompt, about 120k input and
 * 3k output tokens in total, with no prompt-cache savings.
 */
export const DEFAULT_RUN_TOKENS = { input: 120_000, output: 3_000 };

const MOCK_MODEL: ModelInfo = {
  id: MOCK_MODEL_ID,
  name: 'Mock model (offline, scripted)',
  provider: 'mock',
  contextLength: 200_000,
  supportsTools: true,
  pricing: { inputPerMillion: 0, outputPerMillion: 0, cacheReadPerMillion: 0 },
};

function perMillion(value: string | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.round(parsed * 1e6 * 1e6) / 1e6 : 0;
}

/**
 * OpenRouter's public model list (no key needed), cached for six hours, with a bundled
 * snapshot when the network is unavailable. Fetching the list costs nothing.
 */
@Injectable()
export class ModelsService {
  private readonly logger = new Logger(ModelsService.name);
  private cache: { models: ModelInfo[]; fetchedAt: number } | null = null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async list(): Promise<ModelInfo[]> {
    if (this.cache && Date.now() - this.cache.fetchedAt < CACHE_TTL_MS) return this.cache.models;
    const models = (await this.fetchOpenRouter()) ?? this.snapshot();
    this.cache = { models: [MOCK_MODEL, ...models], fetchedAt: Date.now() };
    return this.cache.models;
  }

  async get(id: string): Promise<ModelInfo | undefined> {
    return (await this.list()).find((model) => model.id === id);
  }

  /** Planning cost of one run with the default token profile; 0 for the mock. */
  async estimatedRunCostUsd(id: string): Promise<number | null> {
    const model = await this.get(id);
    if (!model) return null;
    const { inputPerMillion, outputPerMillion } = model.pricing;
    return (
      (DEFAULT_RUN_TOKENS.input * inputPerMillion + DEFAULT_RUN_TOKENS.output * outputPerMillion) /
      1e6
    );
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
        .map((model) => ({
          id: model.id,
          name: model.name ?? model.id,
          provider: 'openrouter' as const,
          contextLength: model.context_length ?? 0,
          supportsTools: true,
          pricing: {
            inputPerMillion: perMillion(model.pricing?.prompt),
            outputPerMillion: perMillion(model.pricing?.completion),
            cacheReadPerMillion: perMillion(model.pricing?.input_cache_read),
          },
        }));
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
      models: Omit<ModelInfo, 'provider'>[];
    };
    return parsed.models.map((model) => ({ ...model, provider: 'openrouter' as const }));
  }
}
