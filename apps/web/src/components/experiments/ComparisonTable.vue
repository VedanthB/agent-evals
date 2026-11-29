<script setup lang="ts">
import { computed } from 'vue';
import type { ArmReport, ExperimentReport, PairedComparison } from '@agent-evals/contracts';
import ArmLabel from '@/components/common/ArmLabel.vue';
import InfoTip from '@/components/common/InfoTip.vue';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import SectionHeading from '@/components/common/SectionHeading.vue';
import { agentDisplayName } from '@/lib/display-names';
import { count, percent, points, seconds, tokens, usd, usdDelta } from '@/lib/format';
import { cn } from '@/lib/utils';

const props = defineProps<{ report: ExperimentReport }>();

interface Row {
  label: string;
  hint: string;
  baseline: string;
  candidate: string;
  baselineDetail?: string;
  candidateDetail?: string;
  difference: string;
  differenceDetail?: string;
  /** Colour of the difference: good, bad or neutral for the candidate. */
  tone: 'good' | 'bad' | 'neutral';
}

/** Tone of a paired comparison whose interval excludes zero; `higherIsBetter` sets the sign. */
function toneOf(comparison: PairedComparison, higherIsBetter: boolean): Row['tone'] {
  if (comparison.verdict === 'better') return higherIsBetter ? 'good' : 'bad';
  if (comparison.verdict === 'worse') return higherIsBetter ? 'bad' : 'good';
  return 'neutral';
}

/** "a to b", or nothing when there is no interval or it collapses to one value. */
function interval(comparison: PairedComparison, format: (value: number) => string) {
  if (!comparison.ci) return undefined;
  const [low, high] = [format(comparison.ci.low), format(comparison.ci.high)];
  return low === high ? undefined : `${low} to ${high}`;
}

/** An arm's own 95% range as "a–b", or nothing when it collapses. */
function armRange(ci: { low: number; high: number } | null) {
  if (!ci) return undefined;
  const [low, high] = [percent(ci.low), percent(ci.high)];
  return low === high ? undefined : `${low}–${high}`;
}

const diff = (a: number | null, b: number | null) => (a === null || b === null ? null : b - a);

/** The candidate's cost as a multiple of the baseline's, such as "×18.0". */
function costRatio(baseline: number | null, candidate: number | null) {
  if (baseline === null || candidate === null || baseline === 0) return '—';
  return `×${(candidate / baseline).toFixed(1)}`;
}

const rows = computed<Row[]>(() => {
  const { baseline, candidate } = props.report.arms;
  const c = props.report.comparison;
  const free = [baseline, candidate].every(
    (arm) => arm.modelId.startsWith('mock/') && !arm.costUsd.mean,
  );
  const result: Row[] = [
    {
      label: 'Pass rate',
      hint: 'Share of judged trials that passed every required check, averaged over tasks with judged results from both setups.',
      baseline: percent(baseline.passRate.n ? baseline.passRate.mean : null),
      candidate: percent(candidate.passRate.n ? candidate.passRate.mean : null),
      baselineDetail: armRange(baseline.passRate.ci),
      candidateDetail: armRange(candidate.passRate.ci),
      difference: points(c.passRate.n ? c.passRate.meanDifference : null),
      differenceDetail: interval(c.passRate, (v) => points(v, 0, false)),
      tone: toneOf(c.passRate, true),
    },
    {
      label: 'Score',
      hint: 'Weighted check score, averaged over tasks with judged results from both setups. A failed run can earn partial credit.',
      baseline: percent(baseline.score.n ? baseline.score.mean : null),
      candidate: percent(candidate.score.n ? candidate.score.mean : null),
      baselineDetail: armRange(baseline.score.ci),
      candidateDetail: armRange(candidate.score.ci),
      difference: points(c.score.n ? c.score.meanDifference : null),
      differenceDetail: interval(c.score, (v) => points(v, 0, false)),
      tone: toneOf(c.score, true),
    },
    {
      label: `Pass all ${props.report.experiment.trialsPerTask} trials`,
      hint: 'Mean over tasks of the chance that every trial passes (pass^k). Lower than the pass rate when results are inconsistent.',
      baseline: percent(baseline.passAllTrials),
      candidate: percent(candidate.passAllTrials),
      difference: points(diff(baseline.passAllTrials, candidate.passAllTrials)),
      tone: 'neutral',
    },
    {
      label: 'Inconsistent tasks',
      hint: 'Tasks that passed in some trials and failed in others.',
      baseline: `${baseline.flakyTasks.length} of ${props.report.tasks.length}`,
      candidate: `${candidate.flakyTasks.length} of ${props.report.tasks.length}`,
      difference: withUnit(
        signed(candidate.flakyTasks.length - baseline.flakyTasks.length),
        'task',
      ),
      tone: 'neutral',
    },
    free
      ? {
          label: 'Cost per run',
          hint: 'Both configs use the offline mock model, which costs nothing.',
          baseline: 'Free',
          candidate: 'Free',
          difference: '—',
          tone: 'neutral',
        }
      : {
          label: 'Cost per run',
          hint: "Mean model cost of a judged run: its tokens at the model's list price, call by call (or OpenRouter's own figure for OpenRouter models).",
          baseline: usd(baseline.costUsd.mean),
          candidate: usd(candidate.costUsd.mean),
          baselineDetail:
            baseline.costUsd.p90 !== null ? `p90 ${usd(baseline.costUsd.p90)}` : undefined,
          candidateDetail:
            candidate.costUsd.p90 !== null ? `p90 ${usd(candidate.costUsd.p90)}` : undefined,
          difference: usdDelta(c.secondary.costUsd.n ? c.secondary.costUsd.meanDifference : null),
          differenceDetail: interval(c.secondary.costUsd, usdDelta),
          tone: toneOf(c.secondary.costUsd, false),
        },
    ...(free
      ? []
      : [
          {
            label: 'Cost per passed run',
            hint: 'The spend of every finished run, failed and errored ones included, divided by the runs that passed: what one success costs. A cheaper but weaker model has to beat this, not the cost per run.',
            baseline: usd(baseline.costPerPassUsd),
            candidate: usd(candidate.costPerPassUsd),
            difference: costRatio(baseline.costPerPassUsd, candidate.costPerPassUsd),
            tone: 'neutral' as const,
          },
        ]),
    {
      label: 'Duration per run',
      hint: 'Mean wall-clock time of a judged run, from agent start to finish.',
      baseline: seconds(baseline.durationSeconds.mean),
      candidate: seconds(candidate.durationSeconds.mean),
      baselineDetail:
        baseline.durationSeconds.p90 !== null
          ? `p90 ${seconds(baseline.durationSeconds.p90)}`
          : undefined,
      candidateDetail:
        candidate.durationSeconds.p90 !== null
          ? `p90 ${seconds(candidate.durationSeconds.p90)}`
          : undefined,
      difference: signedSeconds(
        c.secondary.durationSeconds.n ? c.secondary.durationSeconds.meanDifference : null,
      ),
      differenceDetail: interval(c.secondary.durationSeconds, signedSeconds),
      tone: toneOf(c.secondary.durationSeconds, false),
    },
    {
      label: 'Turns per run',
      hint: 'Mean number of model calls in a judged run.',
      baseline: count(baseline.turns.mean, 1),
      candidate: count(candidate.turns.mean, 1),
      difference: signed(c.secondary.turns.n ? c.secondary.turns.meanDifference : null, 1),
      differenceDetail: interval(c.secondary.turns, (v) => signed(v, 1)),
      // More turns is a cost signal, not a quality one; cost and duration carry the colour.
      tone: 'neutral',
    },
    {
      label: 'Tool calls per run',
      hint: 'Mean number of tool calls in a judged run.',
      baseline: count(baseline.toolCalls.mean, 1),
      candidate: count(candidate.toolCalls.mean, 1),
      difference: signed(diff(baseline.toolCalls.mean, candidate.toolCalls.mean), 1),
      tone: 'neutral',
    },
    {
      label: 'Tokens per run',
      hint: 'Mean input plus output tokens of a judged run.',
      baseline: tokens(roundOrNull(baseline.totalTokens.mean)),
      candidate: tokens(roundOrNull(candidate.totalTokens.mean)),
      difference: signedTokens(diff(baseline.totalTokens.mean, candidate.totalTokens.mean)),
      tone: 'neutral',
    },
    {
      label: 'Errored runs',
      hint: 'Provider or platform errors leave the run unjudged. Their final-attempt costs still count toward cost per pass.',
      baseline: `${baseline.runs.errored} of ${baseline.runs.judged + baseline.runs.errored}`,
      candidate: `${candidate.runs.errored} of ${candidate.runs.judged + candidate.runs.errored}`,
      difference: withUnit(signed(candidate.runs.errored - baseline.runs.errored), 'run'),
      tone: 'neutral',
    },
  ];
  if (baseline.skillUptake.installed.length || candidate.skillUptake.installed.length) {
    result.push({
      label: 'Skill uptake',
      hint: 'Share of runs in which the agent opened an installed skill with skill_view. A skill the agent never loads cannot help.',
      baseline: uptake(baseline),
      candidate: uptake(candidate),
      baselineDetail: baseline.skillUptake.installed.join(', ') || undefined,
      candidateDetail: candidate.skillUptake.installed.join(', ') || undefined,
      difference: '',
      tone: 'neutral',
    });
  }
  return result;
});

function uptake(arm: ArmReport) {
  if (!arm.skillUptake.installed.length) return 'No skills';
  return arm.skillUptake.rate === null ? '—' : `${percent(arm.skillUptake.rate)} of runs`;
}

/** "−7" → "−7 tasks"; "0" stays "0". */
function withUnit(value: string, noun: string) {
  if (value === '0' || value === '—') return value;
  return `${value} ${noun}${value.replace(/[^0-9]/g, '') === '1' ? '' : 's'}`;
}

function roundOrNull(value: number | null) {
  return value === null ? null : Math.round(value);
}

function signed(value: number | null, digits = 0): string {
  if (value === null || Number.isNaN(value)) return '—';
  const rounded = Number(value.toFixed(digits));
  if (rounded === 0) return '0';
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded).toFixed(digits)}`;
}

function signedSeconds(value: number | null): string {
  if (value === null || Number.isNaN(value)) return '—';
  const text = seconds(Math.abs(value));
  if (/^0(\.0+)? s$/.test(text)) return '0 s';
  return `${value > 0 ? '+' : '−'}${text}`;
}

function signedTokens(value: number | null): string {
  if (value === null || Number.isNaN(value)) return '—';
  const rounded = Math.round(value);
  return rounded === 0 ? '0' : `${rounded > 0 ? '+' : '−'}${tokens(Math.abs(rounded))}`;
}

const toneClass = {
  good: 'text-success-foreground',
  bad: 'text-danger-foreground',
  neutral: 'text-foreground',
};
const toneWord = { good: ' (better)', bad: ' (worse)', neutral: '' };
</script>

<template>
  <section aria-labelledby="comparison-heading" class="space-y-3">
    <SectionHeading
      id="comparison-heading"
      title="Metrics"
      description="Differences are candidate minus baseline. Cost per run, duration and turns show overall means for each setup and differences computed on paired tasks. Ranges show 95% intervals."
    />
    <div class="overflow-hidden rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead class="w-[28%]">Metric</TableHead>
            <TableHead class="w-[24%]">
              <ArmLabel arm="baseline" />
              <span class="mt-0.5 block truncate font-normal">{{
                agentDisplayName(report.arms.baseline.configId, report.arms.baseline.configName)
              }}</span>
            </TableHead>
            <TableHead class="w-[24%]">
              <ArmLabel arm="candidate" />
              <span class="mt-0.5 block truncate font-normal">{{
                agentDisplayName(report.arms.candidate.configId, report.arms.candidate.configName)
              }}</span>
            </TableHead>
            <TableHead>Difference</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="row in rows" :key="row.label">
            <TableCell class="font-medium">
              <span class="inline-flex items-center gap-1.5"
                >{{ row.label }} <InfoTip :text="row.hint" :label="`About ${row.label}`"
              /></span>
            </TableCell>
            <TableCell class="tabular-nums">
              {{ row.baseline }}
              <span v-if="row.baselineDetail" class="ml-1.5 text-xs text-muted-foreground">{{
                row.baselineDetail
              }}</span>
            </TableCell>
            <TableCell class="tabular-nums">
              {{ row.candidate }}
              <span v-if="row.candidateDetail" class="ml-1.5 text-xs text-muted-foreground">{{
                row.candidateDetail
              }}</span>
            </TableCell>
            <TableCell class="tabular-nums">
              <span :class="cn('font-medium', toneClass[row.tone])">{{ row.difference }}</span>
              <span v-if="toneWord[row.tone]" class="sr-only">{{ toneWord[row.tone] }}</span>
              <span v-if="row.differenceDetail" class="ml-1.5 text-xs text-muted-foreground">{{
                row.differenceDetail
              }}</span>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  </section>
</template>
