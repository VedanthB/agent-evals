/**
 * Experiments and runs as the API exposes them. The snapshot freezes exactly what an
 * experiment ran, so editing a task or config file afterwards never changes its meaning.
 */
import { z } from 'zod';
import {
  AgentConfigDefinitionSchema,
  SuiteDefinitionSchema,
  TaskDefinitionSchema,
} from './definitions.js';
import { FileMapSchema, TaskFilesSchema } from './files.js';
import { UsageSchema } from './runner-protocol.js';

export const ArmSchema = z.enum(['baseline', 'candidate']);
export type Arm = z.infer<typeof ArmSchema>;

export const ExperimentStatusSchema = z.enum([
  'queued',
  'running',
  'completed',
  'cancelled',
  'stopped_budget',
]);
export type ExperimentStatus = z.infer<typeof ExperimentStatusSchema>;

export const RunStatusSchema = z.enum(['queued', 'running', 'finished']);
export type RunStatus = z.infer<typeof RunStatusSchema>;

export const RunOutcomeSchema = z.enum(['passed', 'failed', 'errored', 'cancelled']);
export type RunOutcome = z.infer<typeof RunOutcomeSchema>;

/** What the 95% interval of the paired pass-rate difference says (DESIGN.md §8). */
/**
 * The smallest pass-rate difference that matters: 10 points. When the whole 95% interval
 * lies within ±this margin, the two configs performed the same (verdict `equivalent`).
 */
export const EQUIVALENCE_MARGIN = 0.1;

/**
 * better / worse: the interval excludes zero. equivalent: the interval lies within
 * ±EQUIVALENCE_MARGIN, so the configs performed the same. no_difference: the interval
 * includes zero but is too wide to say either. insufficient_data: too few paired tasks.
 */
export const VerdictSchema = z.enum([
  'better',
  'worse',
  'equivalent',
  'no_difference',
  'insufficient_data',
]);
export type Verdict = z.infer<typeof VerdictSchema>;

/** The headline comparison: candidate minus baseline pass rate, paired by task. */
export const ExperimentResultSchema = z.object({
  verdict: VerdictSchema,
  /** Tasks with judged runs in both configs. */
  n: z.number().int().positive(),
  meanDifference: z.number(),
  ci: z.object({ low: z.number(), high: z.number() }).nullable(),
});
export type ExperimentResult = z.infer<typeof ExperimentResultSchema>;

export const SnapshotTaskSchema = z.object({
  id: z.string(),
  definition: TaskDefinitionSchema,
  files: TaskFilesSchema,
  contentHash: z.string(),
});
export type SnapshotTask = z.infer<typeof SnapshotTaskSchema>;

export const SnapshotConfigSchema = z.object({
  definition: AgentConfigDefinitionSchema,
  contentHash: z.string(),
});

export const SnapshotSkillSchema = z.object({
  id: z.string(),
  category: z.string(),
  files: FileMapSchema,
  contentHash: z.string(),
});
export type SnapshotSkill = z.infer<typeof SnapshotSkillSchema>;

export const ExperimentSnapshotSchema = z.object({
  suite: z.object({ definition: SuiteDefinitionSchema, contentHash: z.string() }),
  tasks: z.array(SnapshotTaskSchema).min(1),
  configs: z.object({ baseline: SnapshotConfigSchema, candidate: SnapshotConfigSchema }),
  skills: z.array(SnapshotSkillSchema),
  hermes: z.object({ version: z.string(), commit: z.string() }),
});
export type ExperimentSnapshot = z.infer<typeof ExperimentSnapshotSchema>;

/** Body of `POST /api/experiments` and `POST /api/experiments/estimate`. */
export const CreateExperimentSchema = z.object({
  name: z.string().trim().min(1).max(120),
  hypothesis: z.string().trim().min(1).max(2000),
  suiteId: z.string().min(1),
  baselineConfigId: z.string().min(1),
  candidateConfigId: z.string().min(1),
  trialsPerTask: z.number().int().min(1).max(10),
  budgetUsd: z.number().positive().max(1000),
  /** Optional subset of the suite's task ids; all tasks when omitted. */
  taskIds: z.array(z.string().min(1)).min(1).optional(),
});
export type CreateExperiment = z.infer<typeof CreateExperimentSchema>;

export const ExperimentSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  hypothesis: z.string(),
  suiteId: z.string(),
  baselineConfigId: z.string(),
  candidateConfigId: z.string(),
  /** Either frozen setup uses a real provider, even before a charge is recorded. */
  usesRealModel: z.boolean(),
  trialsPerTask: z.number().int(),
  budgetUsd: z.number(),
  spentUsd: z.number(),
  status: ExperimentStatusSchema,
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  progress: z.object({
    total: z.number().int(),
    queued: z.number().int(),
    running: z.number().int(),
    finished: z.number().int(),
    passed: z.number().int(),
    failed: z.number().int(),
    errored: z.number().int(),
    cancelled: z.number().int(),
  }),
  /** Null until at least one task has judged runs in both configs. */
  result: ExperimentResultSchema.nullable(),
});
export type ExperimentSummary = z.infer<typeof ExperimentSummarySchema>;

export const RunSummarySchema = z.object({
  id: z.string(),
  experimentId: z.string(),
  arm: ArmSchema,
  taskId: z.string(),
  trial: z.number().int(),
  status: RunStatusSchema,
  attempt: z.number().int(),
  outcome: RunOutcomeSchema.nullable(),
  score: z.number().nullable(),
  exitReason: z.string().nullable(),
  errorKind: z.string().nullable(),
  errorMessage: z.string().nullable(),
  costUsd: z.number().nullable(),
  costStatus: z.string().nullable(),
  durationMs: z.number().int().nullable(),
  turns: z.number().int().nullable(),
  toolCalls: z.number().int().nullable(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  /** Checks that failed in the latest attempt, required ones first: the short answer to "why". */
  failedChecks: z.array(z.string()),
});
export type RunSummary = z.infer<typeof RunSummarySchema>;

export const RunDetailSchema = RunSummarySchema.extend({
  finalResponse: z.string().nullable(),
  usage: UsageSchema.nullable(),
  systemPromptSha256: z.string().nullable(),
  treatment: z.unknown().nullable(),
});
export type RunDetail = z.infer<typeof RunDetailSchema>;
