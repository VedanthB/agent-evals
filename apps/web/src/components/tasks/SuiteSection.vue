<script setup lang="ts">
import { computed } from 'vue';
import { ArrowRight, Folder } from '@lucide/vue';
import { sampleSuite, suiteDisplayName } from '@/lib/display-names';
import { isSetupExperiment } from '@/lib/paid-study';
import type { SuiteCatalogEntry } from './task-catalog';
import SuiteTaskTable from './SuiteTaskTable.vue';

const props = defineProps<{
  suite: SuiteCatalogEntry;
  matchingTasks?: SuiteCatalogEntry['tasks'];
  showEvidence: boolean;
}>();
const comparisonCount = computed(
  () => props.suite.experiments.filter((experiment) => !isSetupExperiment(experiment)).length,
);
</script>

<template>
  <section :aria-labelledby="`suite-${suite.definition.id}`" class="min-w-0">
    <RouterLink
      :to="`/suites/${suite.definition.id}`"
      class="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 px-4 py-4 transition-colors hover:bg-subtle focus-visible:z-10 focus-visible:outline-offset-[-2px] sm:gap-x-4 sm:px-5"
    >
      <span
        class="flex size-9 items-center justify-center rounded-md bg-primary-soft text-primary-strong"
      >
        <Folder class="size-4" aria-hidden="true" />
      </span>
      <div class="min-w-0">
        <h3
          :id="`suite-${suite.definition.id}`"
          class="break-words text-base group-hover:text-primary-strong"
        >
          {{ suiteDisplayName(suite.definition.id, suite.definition.name) }}
        </h3>
        <p class="mt-1 max-w-[68ch] text-pretty text-muted-foreground">
          {{ sampleSuite(suite.definition.id)?.purpose ?? suite.definition.description }}
        </p>
        <p class="mt-2 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          <span>{{
            suite.source === 'ui'
              ? 'Local suite'
              : suite.source === 'snapshot'
                ? 'Archived suite'
                : sampleSuite(suite.definition.id)
                  ? 'Included suite'
                  : 'Repo suite'
          }}</span>
          <span aria-hidden="true">·</span>
          <span class="tabular-nums"
            >{{ suite.tasks.length }} {{ suite.tasks.length === 1 ? 'task' : 'tasks' }}</span
          >
          <template v-if="showEvidence">
            <span aria-hidden="true">·</span>
            <span v-if="comparisonCount">
              {{ comparisonCount }} paid {{ comparisonCount === 1 ? 'comparison' : 'comparisons' }}
            </span>
            <span v-else-if="suite.experiments.length">Paid setup checks</span>
            <span v-else>No paid results yet</span>
          </template>
        </p>
      </div>
      <ArrowRight
        class="mt-2 size-4 shrink-0 text-muted-foreground group-hover:text-primary-strong"
        aria-hidden="true"
      />
    </RouterLink>
    <SuiteTaskTable v-if="matchingTasks?.length" :tasks="matchingTasks" compact />
  </section>
</template>
