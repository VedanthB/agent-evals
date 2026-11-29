/**
 * Shapes returned by the read endpoints the web app uses: the experiment report, catalog
 * rows, run detail and trace events. Types only; the API builds them from validated data.
 */
import type { ConfigChange } from './config-changes.js';
import type {
  AgentConfigDefinition,
  ModelProvider,
  SuiteDefinition,
  TaskDefinition,
} from './definitions.js';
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
  /**
   * Recorded final-attempt costs of finished runs divided by passes. Null with no passes or
   * when any included run's cost is unknown. Experiment spend also includes earlier attempts.
   */
  costPerPassUsd: number | null;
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
  configChanges: ConfigChange[];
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
  source: 'file' | 'ui';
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

export interface CatalogTaskRow extends TaskRow {
  source: 'file' | 'ui';
}

/** A task's identity and labels, for lists that only need names (search, run tables). */
export interface TaskSummary {
  id: string;
  suiteId: string;
  suiteName: string;
  slug: string;
  title: string;
  tags: string[];
  source: CatalogTaskRow['source'];
  /** Compared with an experiment's snapshot to tell whether the task changed since. */
  contentHash: string;
}

export interface SuiteWithTasks extends SuiteRow {
  tasks: CatalogTaskRow[];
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

/** US dollars per million tokens. */
export interface RateCard {
  inputPerMillion: number;
  outputPerMillion: number;
  cacheReadPerMillion: number;
  /** Five-minute prompt-cache writes; 0 when the provider doesn't charge for them. */
  cacheWritePerMillion: number;
}

export interface ModelPricing extends RateCard {
  /**
   * A second rate card for model calls whose prompt (uncached input plus cache reads and
   * writes) is longer than `aboveInputTokens`, as Claude Haiku 5.5 bills above 100K tokens.
   */
  longContext?: RateCard & { aboveInputTokens: number };
}

export interface ModelInfo {
  id: string;
  name: string;
  provider: ModelProvider;
  contextLength: number;
  supportsTools: boolean;
  pricing: ModelPricing;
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
  /** Runs ready to start for over half a minute while none is running: no worker is taking work. */
  runsWaiting: number;
  hermes: { version: string; commit: string };
  hermesAvailable: boolean;
  /** Which paid providers have a key, so their configs can run. */
  providers: { anthropic: boolean; openrouter: boolean };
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
  /** Read before the events, so a finished status means the page holds the attempt's last events. */
  status: RunStatus;
  events: TraceEventRow[];
  /** Opaque position after this page's last event; pass it as `after` to read on. */
  cursor: number;
  /** More events follow this page. */
  hasMore: boolean;
}
