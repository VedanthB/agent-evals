/**
 * The protocol between the worker and `runner/hermes_runner.py`.
 *
 * The worker writes one {@link RunSpec} as JSON to the runner's stdin. The runner writes
 * {@link RunnerEvent}s as JSON lines to file descriptor 3 (stdout and stderr belong to
 * Hermes). Field names are camelCase on both sides; the Python runner mirrors this file,
 * so a change here needs the same change there and a protocol version bump.
 */
import { z } from 'zod';

/** Bumped on any incompatible change to the spec or the events. */
export const RUNNER_PROTOCOL_VERSION = 1;

export const ReasoningSchema = z.object({
  enabled: z.boolean(),
  effort: z.enum(['low', 'medium', 'high']).optional(),
});

/** Everything the runner needs for one attempt of one run. */
export const RunSpecSchema = z.object({
  protocolVersion: z.literal(RUNNER_PROTOCOL_VERSION),
  runId: z.string().min(1),
  attempt: z.number().int().positive(),
  prompt: z.string().min(1),
  model: z.object({
    id: z.string().min(1),
    /**
     * Hermes's provider name, which picks its wire format: `anthropic` uses the Messages API.
     * Absent, Hermes works it out from `baseUrl` (OpenRouter, or the mock's OpenAI-style API).
     */
    provider: z.enum(['anthropic', 'openrouter']).optional(),
    baseUrl: z.url(),
    /** Never logged or echoed; the runner hands it straight to Hermes. */
    apiKey: z.string(),
    reasoning: ReasoningSchema.nullable(),
    providersOrder: z.array(z.string()).optional(),
    providersAllowed: z.array(z.string()).optional(),
  }),
  /** Always explicit: Hermes treats a missing list as "every tool". */
  toolsets: z.array(z.string().min(1)).min(1),
  maxIterations: z.number().int().positive(),
  memoryEnabled: z.boolean(),
  /** What must be visible in the system prompt for the run to count (see DESIGN §5.2). */
  treatment: z.object({
    skills: z.array(z.string()),
    memorySnippets: z.array(z.string()),
  }),
});
export type RunSpec = z.infer<typeof RunSpecSchema>;

/** Hermes's own cost status values (agent/usage_pricing.py). */
export const CostStatusSchema = z.enum(['actual', 'estimated', 'included', 'unknown']);
export type CostStatus = z.infer<typeof CostStatusSchema>;

/** Cumulative token usage and cost for a run, as counted by Hermes. */
export const UsageSchema = z.object({
  apiCalls: z.number().int().nonnegative(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  cacheReadTokens: z.number().int().nonnegative(),
  cacheWriteTokens: z.number().int().nonnegative(),
  reasoningTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(),
  costUsd: z.number().nonnegative().nullable(),
  costStatus: CostStatusSchema,
  costSource: z.string(),
});
export type Usage = z.infer<typeof UsageSchema>;

/** The parts of Hermes's `run_conversation` result the platform relies on. */
export const RunResultSchema = z.object({
  finalResponse: z.string().nullable(),
  completed: z.boolean(),
  failed: z.boolean(),
  interrupted: z.boolean(),
  exitReason: z.string().nullable(),
  error: z.string().nullable(),
  failureReason: z.string().nullable(),
  failureRetryable: z.boolean().nullable(),
  model: z.string().nullable(),
  provider: z.string().nullable(),
  usage: UsageSchema,
  systemPromptSha256: z.string().nullable(),
  /** Raw OpenAI-format messages without the system message; used for trajectory checks. */
  messages: z.array(z.record(z.string(), z.unknown())),
});
export type RunResult = z.infer<typeof RunResultSchema>;

export const TreatmentCheckSchema = z.object({
  ok: z.boolean(),
  skills: z.record(z.string(), z.boolean()),
  memory: z.object({
    expected: z.number().int().nonnegative(),
    found: z.number().int().nonnegative(),
    blockedEntries: z.number().int().nonnegative(),
  }),
});
export type TreatmentCheck = z.infer<typeof TreatmentCheckSchema>;

const eventBase = {
  /** Assigned by the runner, starting at 1, so the worker can detect gaps. */
  seq: z.number().int().positive(),
  /** Milliseconds since the Unix epoch. */
  ts: z.number().int().nonnegative(),
};

export const RunnerEventSchema = z.discriminatedUnion('type', [
  z.object({
    ...eventBase,
    type: z.literal('run.started'),
    hermes: z.object({ version: z.string(), commit: z.string() }),
    pid: z.number().int(),
  }),
  z.object({ ...eventBase, type: z.literal('treatment.checked'), check: TreatmentCheckSchema }),
  z.object({ ...eventBase, type: z.literal('model.call'), usage: UsageSchema }),
  z.object({
    ...eventBase,
    type: z.literal('tool.started'),
    callId: z.string(),
    name: z.string(),
    args: z.unknown(),
  }),
  z.object({
    ...eventBase,
    type: z.literal('tool.finished'),
    callId: z.string(),
    name: z.string(),
    result: z.string(),
    /** Bytes dropped from `result` by the runner's size cap; 0 when complete. */
    truncatedBytes: z.number().int().nonnegative(),
  }),
  z.object({ ...eventBase, type: z.literal('reasoning'), text: z.string() }),
  z.object({ ...eventBase, type: z.literal('run.finished'), result: RunResultSchema }),
  z.object({
    ...eventBase,
    type: z.literal('runner.error'),
    message: z.string(),
    detail: z.string().nullable(),
  }),
]);
export type RunnerEvent = z.infer<typeof RunnerEventSchema>;
export type RunnerEventType = RunnerEvent['type'];
