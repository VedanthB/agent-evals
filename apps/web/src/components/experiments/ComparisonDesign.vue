<script setup lang="ts">
import { computed } from 'vue';
import { ArrowRight, Equal, ListChecks } from '@lucide/vue';
import type { ExperimentDefinitionView, ExperimentReport } from '@agent-evals/contracts';
import { Button } from '@/components/ui/button';
import { registeredStudy, isSetupExperiment } from '@/lib/paid-study';
import ConfigDiff from './ConfigDiff.vue';
import type { TaskExample } from './TaskMatrix.vue';

const props = defineProps<{
  report: ExperimentReport;
  definition?: ExperimentDefinitionView;
  example?: TaskExample;
}>();
const experiment = computed(() => props.report.experiment);
const study = computed(() => registeredStudy(experiment.value.id));
const setup = computed(() => isSetupExperiment(experiment.value));
</script>

<template>
  <section aria-labelledby="design-heading" class="rounded-lg border bg-card">
    <div class="grid gap-4 p-4 sm:p-5">
      <div class="space-y-2">
        <h2 id="design-heading" class="text-base leading-snug">Comparison design</h2>
        <p class="text-sm leading-relaxed text-muted-foreground">
          {{ study?.purpose ?? report.hypothesis }}
        </p>
        <p v-if="setup" class="text-sm font-medium text-primary-strong">
          Paid setup check · excluded from the registered comparisons
        </p>
      </div>
      <div v-if="definition" class="min-w-0 space-y-2">
        <h3 class="text-sm font-medium">What changed</h3>
        <ConfigDiff
          :baseline="definition.configs.baseline.definition"
          :candidate="definition.configs.candidate.definition"
          empty-text="Both sides use the same agent setup."
        />
        <p v-if="study?.code === 'E3'" class="text-xs text-muted-foreground">
          Each model used its lowest supported thinking setting.
        </p>
      </div>
    </div>
    <div class="grid gap-3 border-t bg-subtle/60 p-4 text-sm sm:p-5">
      <p class="flex items-start gap-2 text-muted-foreground">
        <Equal class="mt-0.5 size-4 shrink-0 text-primary-strong" aria-hidden="true" />
        Same prompts, starting files and pass checks for both sides.
      </p>
      <p class="flex items-start gap-2 text-muted-foreground">
        <ListChecks class="mt-0.5 size-4 shrink-0 text-primary-strong" aria-hidden="true" />
        {{ report.tasks.length }} {{ report.tasks.length === 1 ? 'task' : 'tasks' }} ×
        {{ experiment.trialsPerTask }}
        {{ experiment.trialsPerTask === 1 ? 'trial' : 'trials' }} × 2 setups =
        {{ experiment.progress.total }} runs.
      </p>
    </div>
    <div class="grid gap-2 border-t px-4 py-4 sm:px-5">
      <div v-if="example" class="min-w-0">
        <p class="text-sm font-semibold">Compare one trial pair</p>
        <p class="mt-0.5 text-sm text-muted-foreground">
          {{ example.task.title }} · trial {{ example.baseline.trial }}
        </p>
      </div>
      <Button variant="outline" size="sm" class="w-fit" as-child>
        <RouterLink
          :to="{
            path: `/experiments/${experiment.id}`,
            query: {
              tab: 'tasks',
              focusTask: example?.task.taskId,
              focusTrial: example ? String(example.baseline.trial) : undefined,
            },
            hash: '#task-results',
          }"
        >
          {{ example ? 'Open task evidence' : 'See task results' }}
          <ArrowRight aria-hidden="true" />
        </RouterLink>
      </Button>
    </div>
  </section>
</template>
