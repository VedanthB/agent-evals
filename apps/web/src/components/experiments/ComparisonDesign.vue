<script setup lang="ts">
import { computed } from 'vue';
import { ArrowRight } from '@lucide/vue';
import type { ExperimentDefinitionView, ExperimentReport } from '@agent-evals/contracts';
import SectionHeading from '@/components/common/SectionHeading.vue';
import { Button } from '@/components/ui/button';
import { usd } from '@/lib/format';
import { registeredStudy, isSetupExperiment } from '@/lib/paid-study';
import ConfigDiff from './ConfigDiff.vue';

const props = defineProps<{
  report: ExperimentReport;
  definition?: ExperimentDefinitionView;
}>();
const experiment = computed(() => props.report.experiment);
const study = computed(() => registeredStudy(experiment.value.id));
const setup = computed(() => isSetupExperiment(experiment.value));
</script>

<template>
  <section aria-labelledby="design-heading" class="min-w-0 rounded-lg border bg-card">
    <div class="px-4 py-4 sm:px-5">
      <SectionHeading
        id="design-heading"
        :title="setup ? 'Preflight design' : 'Comparison design'"
        :description="study?.purpose ?? report.hypothesis"
      >
        <Button variant="link" class="px-0" as-child>
          <RouterLink
            :to="{
              path: `/experiments/${experiment.id}`,
              query: { tab: 'setup' },
              hash: '#experiment-setup',
            }"
          >
            View saved setup
            <ArrowRight aria-hidden="true" />
          </RouterLink>
        </Button>
      </SectionHeading>
      <p v-if="setup" class="mt-2 text-sm font-medium text-muted-foreground">
        This small live run checked the experiment setup before the main comparisons.
      </p>
    </div>
    <div class="grid divide-y border-t sm:grid-cols-2 sm:divide-x sm:divide-y-0">
      <div class="min-w-0 space-y-2 px-4 py-4 sm:px-5">
        <h3 class="text-sm font-semibold">What changed</h3>
        <ConfigDiff
          v-if="definition"
          :baseline="definition.configs.baseline.definition"
          :candidate="definition.configs.candidate.definition"
          empty-text="Both sides used the same agent setup."
        />
        <p v-else class="text-sm text-muted-foreground">
          {{ study?.change ?? 'See Setup for the saved setting changes.' }}
        </p>
        <p v-if="study?.code === 'E3'" class="text-xs text-muted-foreground">
          Each model used its lowest supported thinking setting.
        </p>
      </div>
      <div class="min-w-0 space-y-2 px-4 py-4 text-sm sm:px-5">
        <h3 class="text-sm font-semibold">Shared trial plan</h3>
        <p class="text-pretty text-muted-foreground">
          Both setups start with the same prompts and files. The grader applies the same checks to
          both results.
        </p>
        <p class="font-medium tabular-nums">
          {{ report.tasks.length }} {{ report.tasks.length === 1 ? 'task' : 'tasks' }} ×
          {{ experiment.trialsPerTask }}
          {{ experiment.trialsPerTask === 1 ? 'trial' : 'trials' }} × 2 setups
        </p>
      </div>
    </div>
    <dl
      class="flex flex-wrap gap-x-6 gap-y-1.5 rounded-b-lg border-t bg-subtle/60 px-4 py-3 text-sm sm:px-5"
    >
      <div class="flex flex-wrap gap-x-2">
        <dt class="text-muted-foreground">Finished runs</dt>
        <dd class="font-medium tabular-nums">
          {{ experiment.progress.finished }} of {{ experiment.progress.total }}
        </dd>
      </div>
      <div class="flex flex-wrap gap-x-2">
        <dt class="text-muted-foreground">Recorded spend</dt>
        <dd class="font-medium tabular-nums">
          {{ usd(experiment.spentUsd) }} of {{ usd(experiment.budgetUsd) }}
        </dd>
      </div>
    </dl>
  </section>
</template>
