<script setup lang="ts">
import type { ExperimentStatus } from '@agent-evals/contracts';
import { experimentStatus } from '@/lib/labels';
import StateBadge from './StateBadge.vue';

defineProps<{ status: ExperimentStatus }>();
</script>

<template>
  <StateBadge
    :state="experimentStatus[status]"
    :spin="status === 'running'"
    :title="experimentStatus[status].description"
  />
</template>
