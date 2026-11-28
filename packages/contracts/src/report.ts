/**
 * Shapes returned by the read endpoints the web app uses: the experiment report, catalog
 * rows, run detail and trace events. Types only; the API builds them from validated data.
 */
import type { AgentConfigDefinition, SuiteDefinition, TaskDefinition } from './definitions.js';
import type {
  Arm,
  ExperimentSummary,
  RunDetail,
  RunOutcome,
  RunStatus,
  Verdict,
} from './experiments.js';
import type { FileMap, TaskFiles } from './files.js';

export interface Interval {
  low: number;
  high: number;
}

export interface ArmSummaryStats {
  n: number;
  mean: number;
  ci: Interval | null;
}

export interface PairedComparison {
  n: number;
  meanDifference: number;
  sdDifference: number | null;
  ci: Interval | null;
  pValue: number | null;
  verdict: Verdict;
  reason: string;
  minimumDetectableEffect: number | null;
  improved: string[];
  regressed: string[];
  unchanged: string[];
}

export interface Distribution {
  mean: number | null;
  median: number | null;
  p90: number | null;
}

export interface ArmReport {
  configId: string;
  configName: string;
  modelId: string;
  passRate: ArmSummaryStats;
  score: ArmSummaryStats;
  /** Mean over tasks of the chance that all trials pass; null before any task completes. */
  passAllTrials: number | null;
  flakyTasks: string[];
  runs: { judged: number; errored: number; cancelled: number; erroredRate: number };
  costUsd: Distribution;
  durationSeconds: Distribution;
  turns: Distribution;
  toolCalls: Distribution;
  totalTokens: Distribution;
  skillUptake: {
    installed: string[];
    runs: number;
    runsWithSkillView: number;
    rate: number | null;
  };
}

export interface MatrixTrial {
  runId: string;
  trial: number;
  status: RunStatus;
  outcome: RunOutcome | null;
  score: number | null;
}

export interface MatrixArm {
  trials: MatrixTrial[];
  completed: number;
  passes: number;
  passRate: number | null;
  meanScore: number | null;
}

export interface MatrixTask {
  taskId: string;
  title: string;
  tags: string[];
  arms: Record<Arm, MatrixArm>;
  difference: number | null;
}

export interface CheckPassRate {
  taskId: string;
  checkId: string;
  type: string;
  required: boolean;
  counts: Record<Arm, { runs: number; passed: number }>;
}

export interface ExperimentReport {
  experiment: ExperimentSummary;
  hypothesis: string;
  hermes: { version: string; commit: string };
  configChanges: { field: string; baseline: unknown; candidate: unknown }[];
  arms: Record<Arm, ArmReport>;
  comparison: {
    passRate: PairedComparison;
    score: PairedComparison;
    erroredCountedAsFailed: {
      verdict: Verdict;
      meanDifference: number;
      ci: Interval | null;
      changesVerdict: boolean;
    };
    planning: {
      sdDifference: number | null;
      /** What this many tasks detects at the planning spread; a bound when the observed spread is zero. */
      typicalDetectable: number | null;
      tasksFor10Points: number | null;
      tasksFor20Points: number | null;
    };
    secondary: Record<'costUsd' | 'durationSeconds' | 'turns', PairedComparison>;
  };
  checks: CheckPassRate[];
  tasks: MatrixTask[];
}

export interface ExperimentDefinitionView {
  suite: { definition: SuiteDefinition; contentHash: string };
  configs: Record<Arm, { definition: AgentConfigDefinition; contentHash: string }>;
  hermes: { version: string; commit: string };
  tasks: { id: string; title: string; tags: string[]; contentHash: string }[];
}

export interface ExperimentEstimate {
  runs: number;
  tasks: number;
  arms: { arm: Arm; configId: string; modelId: string; runCostUsd: number | null }[];
  totalCostUsd: number | null;
  durationMinutes: number;
  /** Smallest pass-rate difference, in points, this design detects 80% of the time. */
  detectablePoints: number | null;
  warnings: string[];
  /** Why the experiment can't start as planned (e.g. no API key for a paid model), or null. */
  blocker: string | null;
}

export interface SuiteRow {
  id: string;
  name: string;
  description: string;
  definition: SuiteDefinition;
  contentHash: string;
  updatedAt: string;
  taskCount: number;
}

export interface TaskRow {
  id: string;
  suiteId: string;
  slug: string;
  title: string;
  tags: string[];
  definition: TaskDefinition;
  files: TaskFiles;
  contentHash: string;
}

export interface SuiteWithTasks extends SuiteRow {
  tasks: TaskRow[];
}

export interface SkillRow {
  id: string;
  name: string;
  description: string;
  category: string;
  files: FileMap;
  contentHash: string;
}

export interface ConfigRow {
  id: string;
  name: string;
  description: string;
  definition: AgentConfigDefinition;
  source: 'file' | 'ui';
  contentHash: string;
  createdAt: string;
}

export interface ModelInfo {
  id: string;
  name: string;
  provider: 'openrouter' | 'mock';
  contextLength: number;
  supportsTools: boolean;
  pricing: { inputPerMillion: number; outputPerMillion: number; cacheReadPerMillion: number };
}

export interface RuntimeInfo {
  available: boolean;
  hermes: { version: string; commit: string };
  toolsets: Record<string, string[]> | null;
}

export interface HealthInfo {
  status: 'ok';
  database: 'up';
  runsInProgress: number;
  hermes: { version: string; commit: string };
  hermesAvailable: boolean;
  openRouterConfigured: boolean;
}

export interface CheckResultRow {
  id: number;
  checkId: string;
  type: string;
  required: boolean;
  weight: number;
  passed: boolean;
  score: number;
  evidence: Record<string, unknown>;
  durationMs: number;
}

export interface RunDetailView extends RunDetail {
  checks: CheckResultRow[];
  artifacts: { kind: 'workspace' | 'messages' | 'log'; sizeBytes: number }[];
}

export interface TraceEventRow {
  seq: number;
  ts: string;
  type: string;
  payload: Record<string, unknown>;
}

export interface RunEventsPage {
  attempt: number;
  status: RunStatus;
  events: TraceEventRow[];
}
