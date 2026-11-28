<script setup lang="ts">
import { computed } from 'vue';
import { BrainCircuit, FlaskConical } from '@lucide/vue';
import type { SuiteRow } from '@agent-evals/contracts';
import ErrorState from '@/components/common/ErrorState.vue';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useSuite } from '@/lib/queries';
import SuiteTaskTable from './SuiteTaskTable.vue';

/**
 * One suite on the Tasks page: what it tests, the memory its tasks share, and its tasks,
 * which it loads itself so one suite failing to load doesn't hold up the others.
 */
const props = defineProps<{ suite: SuiteRow }>();
const detail = useSuite(() => props.suite.id);

const memoryEntries = computed(
  () =>
    props.suite.definition.scenario.memory.length +
    props.suite.definition.scenario.userProfile.length,
);
</script>

<template>
  <section :aria-labelledby="`suite-${suite.id}`" class="overflow-hidden rounded-lg border bg-card">
    <div class="flex flex-wrap items-start justify-between gap-4 border-b px-5 py-4">
      <div class="max-w-[80ch] min-w-0 space-y-1">
        <h2 :id="`suite-${suite.id}`" class="flex flex-wrap items-baseline gap-x-2 text-base">
          <RouterLink :to="`/suites/${suite.id}`" class="hover:underline">{{
            suite.name
          }}</RouterLink>
          <span class="font-mono text-xs font-normal text-muted-foreground">{{ suite.id }}</span>
          <span class="text-sm font-normal text-muted-foreground tabular-nums"
            >{{ suite.taskCount }} tasks</span
          >
        </h2>
        <p class="text-sm text-pretty text-muted-foreground">{{ suite.description }}</p>
        <p
          v-if="memoryEntries"
          class="flex items-center gap-1.5 pt-1 text-xs text-muted-foreground"
        >
          <BrainCircuit class="size-3.5" aria-hidden="true" />
          {{ memoryEntries }} memory entries, loaded only for configs with memory on
        </p>
      </div>
      <Button variant="outline" size="sm" as-child>
        <RouterLink :to="`/experiments/new?suite=${suite.id}`"
          ><FlaskConical /> New experiment on this suite</RouterLink
        >
      </Button>
    </div>
    <div
      v-if="detail.isPending.value"
      class="space-y-3 p-5"
      aria-busy="true"
      :aria-label="`Loading the tasks of ${suite.name}`"
    >
      <Skeleton v-for="row in Math.min(suite.taskCount, 4)" :key="row" class="h-9 w-full" />
    </div>
    <div v-else-if="detail.isError.value" class="p-5">
      <ErrorState
        :what="`the tasks of ${suite.name}`"
        :error="detail.error.value"
        @retry="detail.refetch()"
      />
    </div>
    <SuiteTaskTable v-else-if="detail.data.value" :tasks="detail.data.value.tasks" />
  </section>
</template>
