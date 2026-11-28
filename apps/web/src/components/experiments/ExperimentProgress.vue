<script setup lang="ts">
import { computed } from 'vue';
import type { ExperimentSummary } from '@agent-evals/contracts';
import { Progress } from '@/components/ui/progress';
import { count, usd } from '@/lib/format';

const props = defineProps<{ experiment: ExperimentSummary; compact?: boolean }>();

const p = computed(() => props.experiment.progress);
const value = computed(() =>
  p.value.total ? Math.round((p.value.finished / p.value.total) * 100) : 0,
);
</script>

<template>
  <div v-if="compact" class="flex min-w-36 items-center gap-2">
    <Progress
      :model-value="value"
      class="h-1.5 w-20"
      :aria-label="`${p.finished} of ${p.total} runs finished`"
    />
    <span class="text-xs text-muted-foreground tabular-nums">{{ p.finished }}/{{ p.total }}</span>
  </div>
  <div v-else class="space-y-2">
    <Progress
      :model-value="value"
      class="h-1.5"
      :aria-label="`${p.finished} of ${p.total} runs finished`"
    />
    <p class="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground tabular-nums">
      <span
        ><span class="font-medium text-foreground">{{ count(p.finished) }}</span> of
        {{ count(p.total) }} runs finished</span
      >
      <span v-if="p.running">{{ p.running }} running</span>
      <span v-if="p.queued">{{ p.queued }} queued</span>
      <span v-if="p.errored" class="text-warning-foreground">{{ p.errored }} errored</span>
      <span>{{ usd(experiment.spentUsd) }} of {{ usd(experiment.budgetUsd) }} budget</span>
    </p>
  </div>
</template>
