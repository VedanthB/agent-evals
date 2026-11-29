<script setup lang="ts">
import { computed } from 'vue';
import { ArrowRight } from '@lucide/vue';
import type { ExperimentSummary } from '@agent-evals/contracts';
import ExperimentResult from '@/components/experiments/ExperimentResult.vue';
import { Button } from '@/components/ui/button';
import { isSetupExperiment, registeredStudy, sortStudy } from '@/lib/paid-study';
import { taskPath } from '@/lib/paths';

const props = defineProps<{
  experiments: ExperimentSummary[];
  taskId?: string;
  shownSnapshotId?: string;
}>();

const groups = computed(() =>
  [
    {
      label: 'Comparisons',
      experiments: sortStudy(
        props.experiments.filter((experiment) => !isSetupExperiment(experiment)),
      ),
    },
    {
      label: 'Preflight runs',
      experiments: props.experiments.filter(isSetupExperiment),
    },
  ].filter((group) => group.experiments.length),
);
</script>

<template>
  <div class="min-w-0 divide-y overflow-hidden rounded-xl border bg-card">
    <section v-for="group in groups" :key="group.label" :aria-label="group.label">
      <h3 class="border-b bg-subtle px-4 py-2.5 text-xs font-medium text-muted-foreground sm:px-5">
        {{ group.label }}
      </h3>
      <ul class="divide-y">
        <li
          v-for="experiment in group.experiments"
          :key="experiment.id"
          class="flex min-w-0 flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <div class="min-w-0 space-y-1">
            <RouterLink
              :to="{
                path: `/experiments/${experiment.id}`,
                query: taskId ? { tab: 'tasks', focusTask: taskId } : {},
              }"
              class="inline-flex min-h-7 items-center gap-1.5 text-sm font-semibold break-words hover:text-primary-strong hover:underline"
            >
              <span>
                {{ registeredStudy(experiment.id)?.title ?? experiment.name }}
              </span>
              <ArrowRight class="size-3.5 shrink-0" aria-hidden="true" />
            </RouterLink>
            <p class="text-xs text-muted-foreground">
              {{ registeredStudy(experiment.id)?.change ?? experiment.hypothesis }}
            </p>
          </div>
          <div class="flex shrink-0 flex-wrap items-center gap-2">
            <ExperimentResult :experiment="experiment" />
            <Button
              v-if="taskId && experiment.id !== shownSnapshotId"
              variant="outline"
              size="sm"
              as-child
            >
              <RouterLink :to="{ path: taskPath(taskId), query: { experiment: experiment.id } }">
                View snapshot
              </RouterLink>
            </Button>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>
