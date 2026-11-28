<script setup lang="ts">
import { computed } from 'vue';
import type { Arm, MatrixTrial } from '@agent-evals/contracts';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { percent } from '@/lib/format';
import { armStyle, outcomeKey, runOutcome } from '@/lib/labels';
import { cn } from '@/lib/utils';

const props = defineProps<{ trial: MatrixTrial; arm: Arm }>();

const state = computed(() => runOutcome[outcomeKey(props.trial.status, props.trial.outcome)]);
const label = computed(
  () =>
    `${armStyle[props.arm].label} trial ${props.trial.trial}: ${state.value.label}` +
    (props.trial.score !== null && props.trial.status === 'finished'
      ? `, score ${percent(props.trial.score)}`
      : ''),
);
</script>

<template>
  <Tooltip :delay-duration="150">
    <TooltipTrigger as-child>
      <RouterLink
        :to="`/runs/${trial.runId}`"
        :aria-label="label"
        :class="
          cn(
            'block size-5 shrink-0 rounded-[4px] border-[1.5px] transition-transform hover:scale-110 focus-visible:scale-110',
            state.cell,
          )
        "
      />
    </TooltipTrigger>
    <TooltipContent>{{ label }}</TooltipContent>
  </Tooltip>
</template>
