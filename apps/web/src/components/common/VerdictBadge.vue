<script setup lang="ts">
import { computed } from 'vue';
import type { Verdict } from '@agent-evals/contracts';
import { verdict as verdicts } from '@/lib/labels';
import StateBadge from './StateBadge.vue';

/**
 * A verdict, or with `interim` a running experiment's result so far: neutral and labelled
 * "So far", because stopping the moment a result looks good inflates false wins.
 */
const props = defineProps<{ verdict: Verdict; short?: boolean; interim?: boolean }>();

const shortLabels: Record<Verdict, string> = {
  better: 'Better',
  worse: 'Worse',
  equivalent: 'Same',
  no_difference: 'No difference',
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
const title = computed(() =>
  props.interim
    ? `Still running: this can change. ${verdicts[props.verdict].description}`
    : verdicts[props.verdict].description,
);
</script>

<template>
  <StateBadge :state="state" :label="label" :title="title" />
</template>
