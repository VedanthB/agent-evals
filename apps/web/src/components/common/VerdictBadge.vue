<script setup lang="ts">
import { computed } from 'vue';
import type { Verdict } from '@agent-evals/contracts';
import { verdict as verdicts } from '@/lib/labels';
import StateBadge from './StateBadge.vue';

/**
 * A verdict, or with `interim` a running experiment's result so far: neutral and labelled
 * "So far", because stopping the moment a result looks good inflates false wins.
 */
const props = defineProps<{
  verdict: Verdict;
  short?: boolean;
  interim?: boolean;
  noSpread?: boolean;
}>();

const shortLabels: Record<Verdict, string> = {
  better: 'Better',
  worse: 'Worse',
  equivalent: 'Same',
  no_difference: 'Inconclusive',
  insufficient_data: 'Not enough data',
};

const state = computed(() => {
  const base = verdicts[props.verdict];
  return props.interim && props.verdict !== 'insufficient_data'
    ? { ...base, text: 'text-muted-foreground', soft: 'border-border bg-background' }
    : base;
});
const label = computed(() => {
  const text = props.short ? shortLabels[props.verdict] : verdicts[props.verdict].label;
  return props.interim && props.verdict !== 'insufficient_data' ? `So far: ${text}` : text;
});
const description = computed(() => {
  if (props.noSpread && props.verdict === 'no_difference')
    return 'Every paired task tied. With no variation across tasks, there is no confidence interval to estimate.';
  if (props.noSpread && (props.verdict === 'better' || props.verdict === 'worse'))
    return 'Every paired task moved by the same amount. The verdict uses an exact sign test.';
  return verdicts[props.verdict].description;
});
const title = computed(() =>
  props.interim ? `Still running: this can change. ${description.value}` : description.value,
);
</script>

<template>
  <StateBadge :state="state" :label="label" :title="title" />
</template>
