/**
 * Process configuration, read once from the environment and validated, so a bad value
 * stops start-up with a clear message instead of failing later inside a run.
 */
import { hostname } from 'node:os';
import path from 'node:path';
import { z } from 'zod';

const booleanFlag = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

const EnvSchema = z.object({
  DATABASE_URL: z.string().min(1),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(8080),
  /** Root holding `suites/`, `configs/`, `library/skills/` and `results/`. */
  CATALOG_DIR: z.string().default(process.cwd()),
  /** Run sandboxes are created under this directory. */
  DATA_DIR: z.string().default(path.join(process.cwd(), 'data')),
  /** Built web app to serve from `/`; unset in development, where Vite serves it. */
  WEB_DIST_DIR: z.string().optional(),
  /** Claude models called directly (provider `anthropic`). Empty counts as unset. */
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_BASE_URL: z.url().default('https://api.anthropic.com'),
  /** Any vendor's models through one key (provider `openrouter`). Empty counts as unset. */
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_BASE_URL: z.url().default('https://openrouter.ai/api/v1'),
  HERMES_PYTHON: z.string().default('/opt/hermes/.venv/bin/python'),
  RUNNER_PATH: z.string().default('/opt/agent-evals-runner/hermes_runner.py'),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(3),
  WORKER_ID: z.string().default(`${hostname()}-${process.pid}`),
  /** First uid of the per-slot sandbox users; `off` runs agents as the worker's own user. */
  SANDBOX_UID_BASE: z.union([z.literal('off'), z.coerce.number().int().min(1000)]).default('off'),
  MOCK_MODEL_PORT: z.coerce.number().int().min(0).default(0),
  /** `simulated` plays mock configs without Hermes, for development outside the image. */
  AGENT_RUNNER: z.enum(['hermes', 'simulated']).default('hermes'),
  /** Load results/*.json bundles on start-up when the database has no experiments. */
  IMPORT_BUNDLED_RESULTS: booleanFlag.default(true),
});

export type AppConfig = Readonly<z.infer<typeof EnvSchema>>;

export const APP_CONFIG = Symbol('APP_CONFIG');

/** Parses `env`; throws one readable error listing every invalid variable. */
export function loadAppConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  }
  return Object.freeze(parsed.data);
}
