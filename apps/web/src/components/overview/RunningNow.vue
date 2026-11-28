<script setup lang="ts">
import { computed } from 'vue';
import type { ExperimentSummary } from '@agent-evals/contracts';
import ExperimentProgress from '@/components/experiments/ExperimentProgress.vue';
import { Button } from '@/components/ui/button';

/** Experiments in flight, with their progress; the list polls while any is live. */
const props = defineProps<{ experiments: ExperimentSummary[] }>();

const live = computed(() =>
  props.experiments.filter((e) => e.status === 'running' || e.status === 'queued'),
);
</script>

<template>
  <section aria-labelledby="running-heading" class="rounded-lg border bg-card">
    <div class="flex items-center justify-between gap-3 border-b px-5 py-4">
      <h2 id="running-heading" class="text-base">Running now</h2>
      <span
        v-if="live.length"
        class="inline-flex items-center gap-1.5 text-xs font-medium text-candidate-foreground"
      >
        <span
          class="size-1.5 rounded-full bg-primary motion-safe:animate-pulse"
          aria-hidden="true"
        />
        {{ live.length }} live
      </span>
    </div>
    <ul v-if="live.length" class="divide-y">
      <li v-for="experiment in live" :key="experiment.id" class="space-y-2 px-5 py-3">
        <RouterLink
          :to="`/experiments/${experiment.id}`"
          class="block truncate text-sm font-medium hover:underline"
          >{{ experiment.name }}</RouterLink
        >
        <ExperimentProgress :experiment="experiment" compact />
      </li>
    </ul>
    <div v-else class="px-5 py-6 text-sm text-muted-foreground">
      <p>Nothing is running.</p>
      <Button variant="outline" size="sm" class="mt-3" as-child>
        <RouterLink to="/experiments/new">Start an experiment</RouterLink>
      </Button>
    </div>
  </section>
</template>
