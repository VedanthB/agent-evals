<script setup lang="ts">
import type { Verdict } from '@agent-evals/contracts';
import { verdict as verdicts } from '@/lib/labels';
import StateBadge from './StateBadge.vue';

defineProps<{ verdict: Verdict; short?: boolean }>();

const shortLabels: Record<Verdict, string> = {
  better: 'Better',
  worse: 'Worse',
  no_difference: 'No difference',
  insufficient_data: 'Not enough data',
};
</script>

<template>
  <StateBadge
    :state="verdicts[verdict]"
    :label="short ? shortLabels[verdict] : undefined"
    :title="verdicts[verdict].description"
  />
</template>
