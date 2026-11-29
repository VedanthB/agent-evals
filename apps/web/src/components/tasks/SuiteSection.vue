<script setup lang="ts">
import { ArrowRight, Folder } from '@lucide/vue';
import { sampleSuite, suiteDisplayName } from '@/lib/display-names';
import type { SuiteCatalogEntry } from './task-catalog';
import SuiteTaskTable from './SuiteTaskTable.vue';

defineProps<{ suite: SuiteCatalogEntry; showTasks?: boolean }>();
</script>

<template>
  <section :aria-labelledby="`suite-${suite.definition.id}`" class="min-w-0">
    <RouterLink
      :to="`/suites/${suite.definition.id}`"
      class="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 rounded-md px-3 py-4 transition-colors hover:bg-subtle sm:gap-x-4 sm:px-5"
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
                  ? 'Included example'
                  : 'Repo suite'
          }}</span>
          <span aria-hidden="true">·</span>
          <span class="tabular-nums"
            >{{ suite.tasks.length }} {{ suite.tasks.length === 1 ? 'task' : 'tasks' }}</span
          >
        </p>
      </div>
      <ArrowRight
        class="mt-2 size-4 shrink-0 text-muted-foreground group-hover:text-primary-strong"
        aria-hidden="true"
      />
    </RouterLink>
    <SuiteTaskTable v-if="showTasks && suite.tasks.length" :tasks="suite.tasks" compact />
  </section>
</template>
