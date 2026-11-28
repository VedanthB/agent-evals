<script setup lang="ts">
import type { RunOutcome, RunStatus } from '@agent-evals/contracts';
import { outcomeKey, runOutcome } from '@/lib/labels';
import StateBadge from './StateBadge.vue';

const props = defineProps<{ status: RunStatus; outcome: RunOutcome | null }>();
const key = () => outcomeKey(props.status, props.outcome);
</script>

<template>
  <StateBadge
    :state="runOutcome[key()]"
    :spin="key() === 'running'"
    :title="runOutcome[key()].description"
  />
</template>
