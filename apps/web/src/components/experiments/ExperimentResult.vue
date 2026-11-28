<script setup lang="ts">
import type { ExperimentSummary } from '@agent-evals/contracts';
import VerdictBadge from '@/components/common/VerdictBadge.vue';
import { points } from '@/lib/format';

/** The headline result of an experiment in one line, for lists. */
defineProps<{ experiment: ExperimentSummary }>();
</script>

<template>
  <div v-if="experiment.result" class="flex flex-col items-start gap-1">
    <VerdictBadge :verdict="experiment.result.verdict" short />
    <span class="text-xs text-muted-foreground tabular-nums">
      {{ points(experiment.result.meanDifference) }}
      <template
        v-if="experiment.result.ci && experiment.result.ci.low !== experiment.result.ci.high"
      >
        ({{ points(experiment.result.ci.low, 0, false) }} to
        {{ points(experiment.result.ci.high, 0, false) }})
      </template>
      · {{ experiment.result.n }} tasks
    </span>
  </div>
  <span v-else class="text-sm text-muted-foreground">No results yet</span>
</template>
