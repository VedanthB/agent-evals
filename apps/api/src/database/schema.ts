/**
 * Database schema (DESIGN.md §9). Definitions are keyed by content hash and imported from
 * files; experiments freeze what they ran in `snapshot`; the `runs` table doubles as the
 * work queue, claimed with leases and fenced by `lease_token` (DESIGN.md §7).
 */
import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type {
  AgentConfigDefinition,
  ExperimentSnapshot,
  FileMap,
  SuiteDefinition,
  TaskDefinition,
  TaskFiles,
  TreatmentCheck,
  Usage,
} from '@agent-evals/contracts';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const suites = pgTable('suites', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  definition: jsonb('definition').$type<SuiteDefinition>().notNull(),
  contentHash: text('content_hash').notNull(),
  source: text('source').$type<'file' | 'ui'>().notNull().default('file'),
  sourcePath: text('source_path'),
  updatedAt: updatedAt(),
});

export const tasks = pgTable(
  'tasks',
  {
    /** `<suite>/<task>`. */
    id: text('id').primaryKey(),
    suiteId: text('suite_id')
      .notNull()
      .references(() => suites.id),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    tags: text('tags').array().notNull(),
    definition: jsonb('definition').$type<TaskDefinition>().notNull(),
    files: jsonb('files').$type<TaskFiles>().notNull(),
    source: text('source').$type<'file' | 'ui'>().notNull().default('file'),
    contentHash: text('content_hash').notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex('tasks_suite_slug_idx').on(table.suiteId, table.slug)],
);

export const skills = pgTable('skills', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  files: jsonb('files').$type<FileMap>().notNull(),
  contentHash: text('content_hash').notNull(),
  updatedAt: updatedAt(),
});

export const agentConfigs = pgTable('agent_configs', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  definition: jsonb('definition').$type<AgentConfigDefinition>().notNull(),
  /** `file` for configs/*.yaml, `ui` for configs created in the browser. */
  source: text('source').$type<'file' | 'ui'>().notNull(),
  contentHash: text('content_hash').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const experimentStatus = pgEnum('experiment_status', [
  'queued',
  'running',
  'completed',
  'cancelled',
  'stopped_budget',
]);

export const experiments = pgTable(
  'experiments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    hypothesis: text('hypothesis').notNull(),
    suiteId: text('suite_id').notNull(),
    baselineConfigId: text('baseline_config_id').notNull(),
    candidateConfigId: text('candidate_config_id').notNull(),
    trialsPerTask: integer('trials_per_task').notNull(),
    budgetUsd: doublePrecision('budget_usd').notNull(),
    spentUsd: doublePrecision('spent_usd').notNull().default(0),
    /** Historical average used by experiments created before per-arm reservations. */
    estimatedRunCostUsd: doublePrecision('estimated_run_cost_usd').notNull().default(0),
    estimatedBaselineRunCostUsd: doublePrecision('estimated_baseline_run_cost_usd'),
    estimatedCandidateRunCostUsd: doublePrecision('estimated_candidate_run_cost_usd'),
    status: experimentStatus('status').notNull().default('queued'),
    snapshot: jsonb('snapshot').$type<ExperimentSnapshot>().notNull(),
    /** Set by the API; only the worker acts on it (DESIGN.md §7, cancellation). */
    cancelRequestedAt: timestamp('cancel_requested_at', { withTimezone: true }),
    createdAt: createdAt(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [index('experiments_created_idx').on(table.createdAt)],
);

export const runStatus = pgEnum('run_status', ['queued', 'running', 'finished']);
export const runOutcome = pgEnum('run_outcome', ['passed', 'failed', 'errored', 'cancelled']);

export const runs = pgTable(
  'runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    experimentId: uuid('experiment_id')
      .notNull()
      .references(() => experiments.id, { onDelete: 'cascade' }),
    arm: text('arm').$type<'baseline' | 'candidate'>().notNull(),
    taskId: text('task_id').notNull(),
    trial: integer('trial').notNull(),
    /** Claim order: interleaved across arms and tasks so partial results stay paired. */
    queueOrder: integer('queue_order').notNull(),
    status: runStatus('status').notNull().default('queued'),
    attempt: integer('attempt').notNull().default(0),
    leaseToken: uuid('lease_token'),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
    workerId: text('worker_id'),
    /** Retry backoff: not claimable before this time. */
    notBefore: timestamp('not_before', { withTimezone: true }),
    outcome: runOutcome('outcome'),
    score: doublePrecision('score'),
    exitReason: text('exit_reason'),
    errorKind: text('error_kind'),
    errorMessage: text('error_message'),
    finalResponse: text('final_response'),
    usage: jsonb('usage').$type<Usage>(),
    costUsd: doublePrecision('cost_usd'),
    costStatus: text('cost_status'),
    durationMs: integer('duration_ms'),
    turns: integer('turns'),
    toolCalls: integer('tool_calls'),
    systemPromptSha256: text('system_prompt_sha256'),
    treatment: jsonb('treatment').$type<TreatmentCheck>(),
    createdAt: createdAt(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [
    index('runs_claim_idx')
      .on(table.queueOrder)
      .where(sql`${table.status} = 'queued'`),
    index('runs_experiment_idx').on(table.experimentId, table.arm, table.taskId),
    index('runs_lease_idx')
      .on(table.leaseExpiresAt)
      .where(sql`${table.status} = 'running'`),
    uniqueIndex('runs_cell_idx').on(table.experimentId, table.arm, table.taskId, table.trial),
  ],
);

export const runEvents = pgTable(
  'run_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    runId: uuid('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    attempt: integer('attempt').notNull(),
    seq: integer('seq').notNull(),
    ts: timestamp('ts', { withTimezone: true }).notNull(),
    type: text('type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  },
  (table) => [uniqueIndex('run_events_seq_idx').on(table.runId, table.attempt, table.seq)],
);

export const checkResults = pgTable(
  'check_results',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    runId: uuid('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    attempt: integer('attempt').notNull(),
    checkId: text('check_id').notNull(),
    type: text('type').notNull(),
    required: boolean('required').notNull(),
    weight: doublePrecision('weight').notNull(),
    passed: boolean('passed').notNull(),
    score: doublePrecision('score').notNull(),
    evidence: jsonb('evidence').$type<Record<string, unknown>>().notNull(),
    scorerVersion: text('scorer_version').notNull(),
    durationMs: integer('duration_ms').notNull(),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex('check_results_run_idx').on(table.runId, table.attempt, table.checkId)],
);

export const runArtifacts = pgTable(
  'run_artifacts',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    runId: uuid('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    attempt: integer('attempt').notNull(),
    /** `workspace` (final files), `messages` (raw transcript), `log` (runner output). */
    kind: text('kind').$type<'workspace' | 'messages' | 'log'>().notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    content: jsonb('content').$type<unknown>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex('run_artifacts_kind_idx').on(table.runId, table.attempt, table.kind)],
);
