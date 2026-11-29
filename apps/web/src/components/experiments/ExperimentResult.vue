<script setup lang="ts">
import { computed } from 'vue';
import type { ExperimentSummary, Verdict } from '@agent-evals/contracts';
import VerdictBadge from '@/components/common/VerdictBadge.vue';
import { points } from '@/lib/format';

/**
 * The headline result of an experiment in one line, for lists. By default it reads as the
 * candidate against the baseline; `from="baseline"` restates it from the baseline's side,
 * for a config page where that config was the baseline.
 */
const props = defineProps<{ experiment: ExperimentSummary; from?: 'baseline' | 'candidate' }>();

const flipped: Record<Verdict, Verdict> = {
  better: 'worse',
  worse: 'better',
  equivalent: 'equivalent',
  no_difference: 'no_difference',
  insufficient_data: 'insufficient_data',
};
const interim = computed(() => ['queued', 'running'].includes(props.experiment.status));

const view = computed(() => {
  const result = props.experiment.result;
  if (!result) return null;
  if (props.from !== 'baseline') return result;
  return {
    ...result,
    verdict: flipped[result.verdict],
    meanDifference: -result.meanDifference,
    ci: result.ci ? { low: -result.ci.high, high: -result.ci.low } : null,
  };
});
</script>

<template>
  <div v-if="view" class="flex flex-col items-start gap-1">
    <VerdictBadge
      :verdict="view.verdict"
      short
      :interim="interim"
      :no-spread="view.ci !== null && view.ci.low === view.ci.high"
    />
    <span class="text-xs text-muted-foreground tabular-nums">
      {{ points(view.meanDifference) }}
      <template v-if="view.ci && view.ci.low !== view.ci.high">
        ({{ points(view.ci.low, 0, false) }} to {{ points(view.ci.high, 0, false) }})
      </template>
      · {{ view.n }} tasks
    </span>
  </div>
  <span v-else class="text-sm text-muted-foreground">No results yet</span>
</template>
