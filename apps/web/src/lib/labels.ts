/**
 * Words, icons and colour classes for every state the UI shows. Kept in one place so a
 * status reads the same on every screen, and never by colour alone.
 */
import type { Component } from 'vue';
import {
  Ban,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock,
  LoaderCircle,
  MinusCircle,
  MoveHorizontal,
  TriangleAlert,
  TrendingDown,
  TrendingUp,
  Equal,
  CircleHelp,
} from '@lucide/vue';
import {
  EQUIVALENCE_MARGIN,
  type ExperimentStatus,
  type ModelProvider,
  type RunOutcome,
  type RunStatus,
  type Verdict,
} from '@agent-evals/contracts';

/** Where a config's model calls go, as people say it. */
export const providerLabel: Record<ModelProvider, string> = {
  anthropic: 'Anthropic',
  openrouter: 'OpenRouter',
  mock: 'Mock (offline)',
};

export interface StateStyle {
  label: string;
  icon: Component;
  /** Text and icon colour. */
  text: string;
  /** Soft background for badges and banners. */
  soft: string;
  description: string;
}

export const experimentStatus: Record<ExperimentStatus, StateStyle> = {
  queued: {
    label: 'Queued',
    icon: Clock,
    text: 'text-muted-foreground',
    // Neutral states are outlined: a grey fill disappears on the grey canvas.
    soft: 'border-border bg-background',
    description: 'Waiting for a free worker slot.',
  },
  running: {
    label: 'Running',
    icon: LoaderCircle,
    text: 'text-primary-strong',
    soft: 'bg-primary-soft',
    description: 'Runs are in progress; the report fills in as they finish.',
  },
  // Neutral on purpose: green is kept for results (better, passed), so a finished
  // experiment never looks like a win before its verdict is read.
  completed: {
    label: 'Completed',
    icon: CircleCheck,
    text: 'text-muted-foreground',
    soft: 'border-border bg-background',
    description: 'Every run has finished.',
  },
  cancelled: {
    label: 'Cancelled',
    icon: Ban,
    text: 'text-muted-foreground',
    soft: 'border-border bg-background',
    description: 'Stopped on request; finished runs are kept.',
  },
  stopped_budget: {
    label: 'Budget reached',
    icon: TriangleAlert,
    text: 'text-warning-foreground',
    soft: 'bg-warning-soft',
    description: 'Stopped because the next runs would exceed the budget.',
  },
};

export interface OutcomeStyle extends StateStyle {
  /** Classes for the small matrix square. */
  cell: string;
}

export const runOutcome: Record<RunOutcome | 'queued' | 'running', OutcomeStyle> = {
  passed: {
    label: 'Passed',
    icon: CircleCheck,
    text: 'text-success-foreground',
    soft: 'bg-success-soft',
    description: 'Every required check passed.',
    cell: 'bg-success border-success',
  },
  failed: {
    label: 'Failed',
    icon: CircleX,
    text: 'text-danger-foreground',
    soft: 'bg-danger-soft',
    description: 'A required check failed.',
    cell: 'bg-background border-danger',
  },
  errored: {
    label: 'Errored',
    icon: TriangleAlert,
    text: 'text-warning-foreground',
    soft: 'bg-warning-soft',
    description:
      'Could not be judged (provider or platform problem); excluded from the statistics.',
    cell: 'border-warning bg-[repeating-linear-gradient(45deg,var(--warning)_0_2px,transparent_2px_5px)]',
  },
  cancelled: {
    label: 'Cancelled',
    icon: MinusCircle,
    text: 'text-muted-foreground',
    soft: 'bg-muted',
    description: 'Not run to completion.',
    cell: 'border-mark bg-[linear-gradient(135deg,transparent_45%,var(--mark)_45%_55%,transparent_55%)]',
  },
  queued: {
    label: 'Queued',
    icon: CircleDashed,
    text: 'text-muted-foreground',
    soft: 'bg-muted',
    description: 'Waiting to run.',
    cell: 'border-dashed border-mark bg-background',
  },
  running: {
    label: 'Running',
    icon: LoaderCircle,
    text: 'text-primary-strong',
    soft: 'bg-primary-soft',
    description: 'In progress.',
    cell: 'border-primary bg-primary/20 animate-pulse',
  },
};

export function outcomeKey(status: RunStatus, outcome: RunOutcome | null): keyof typeof runOutcome {
  if (status === 'queued') return 'queued';
  if (status === 'running') return 'running';
  return outcome ?? 'queued';
}

export const verdict: Record<Verdict, StateStyle & { headline: (candidate: string) => string }> = {
  better: {
    label: 'Better',
    icon: TrendingUp,
    text: 'text-success-foreground',
    soft: 'bg-success-soft',
    description: 'The whole 95% interval is above zero.',
    headline: (candidate) => `${candidate} is better`,
  },
  worse: {
    label: 'Worse',
    icon: TrendingDown,
    text: 'text-danger-foreground',
    soft: 'bg-danger-soft',
    description: 'The whole 95% interval is below zero.',
    headline: (candidate) => `${candidate} is worse`,
  },
  equivalent: {
    label: 'Same',
    icon: Equal,
    text: 'text-foreground',
    soft: 'bg-muted',
    description: `The whole 95% interval lies within ±${Math.round(EQUIVALENCE_MARGIN * 100)} points: any difference is too small to matter.`,
    headline: () => `Same within ±${Math.round(EQUIVALENCE_MARGIN * 100)} points`,
  },
  no_difference: {
    label: 'No detectable difference',
    icon: MoveHorizontal,
    text: 'text-foreground',
    soft: 'bg-muted',
    description:
      'The 95% interval includes zero but is too wide to rule out a real difference: the data cannot tell the two apart.',
    headline: () => 'No detectable difference',
  },
  insufficient_data: {
    label: 'Not enough data',
    icon: CircleHelp,
    text: 'text-warning-foreground',
    soft: 'bg-warning-soft',
    description: 'At least 6 tasks with results in both configs are needed for a verdict.',
    headline: () => 'Not enough data for a verdict yet',
  },
};

export const armStyle = {
  baseline: {
    label: 'Baseline',
    text: 'text-baseline-foreground',
    fill: 'bg-baseline',
    stroke: 'var(--baseline)',
  },
  candidate: {
    label: 'Candidate',
    text: 'text-candidate-foreground',
    fill: 'bg-candidate',
    stroke: 'var(--candidate)',
  },
} as const;
