<script setup lang="ts">
import { computed } from 'vue';
import { FlaskConical } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import TableSkeleton from '@/components/common/TableSkeleton.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import SuiteTaskTable from '@/components/tasks/SuiteTaskTable.vue';
import { Button } from '@/components/ui/button';
import { useSuite } from '@/lib/queries';

const props = defineProps<{ id: string }>();
const suite = useSuite(() => props.id);

const scenario = computed(() => suite.data.value?.definition.scenario);
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Tasks', to: '/suites' }, { label: suite.data.value?.name ?? id }]"
    :title="suite.data.value?.name"
    :description="suite.data.value?.description"
    :loading="suite.isPending.value"
  >
    <template v-if="suite.data.value" #meta>
      <span class="font-mono text-[13px]">{{ suite.data.value.id }}</span>
      <span class="tabular-nums">{{ suite.data.value.tasks.length }} tasks</span>
      <span class="tabular-nums">
        {{ suite.data.value.definition.defaults.timeoutSeconds }} s per task by default; turn limits
        come from the config
      </span>
    </template>
    <template v-if="suite.data.value" #actions>
      <Button as-child>
        <RouterLink :to="`/experiments/new?suite=${id}`"
          ><FlaskConical /> New experiment on this suite</RouterLink
        >
      </Button>
    </template>
  </PageHeader>

  <PageBody>
    <ErrorState
      v-if="suite.isError.value"
      what="this suite"
      :error="suite.error.value"
      @retry="suite.refetch()"
    />
    <TableSkeleton v-else-if="suite.isPending.value" :columns="3" />
    <template v-else-if="suite.data.value">
      <section
        v-if="scenario && (scenario.memory.length || scenario.userProfile.length)"
        aria-labelledby="scenario-heading"
        class="space-y-3"
      >
        <div>
          <h2 id="scenario-heading" class="text-base">Scenario memory</h2>
          <p class="mt-1 max-w-[70ch] text-sm text-pretty text-muted-foreground">
            Facts about the client that configs with memory turned on find in Hermes’s memory files.
            Configs without memory have to work without them.
          </p>
        </div>
        <div class="grid items-start gap-4 lg:grid-cols-2">
          <div v-if="scenario.memory.length" class="rounded-lg border bg-card">
            <p class="border-b px-4 py-2.5 text-xs font-medium text-muted-foreground">
              MEMORY.md · {{ scenario.memory.length }} entries
            </p>
            <ul class="divide-y text-sm">
              <li
                v-for="(entry, index) in scenario.memory"
                :key="index"
                class="px-4 py-2.5 text-pretty"
              >
                {{ entry }}
              </li>
            </ul>
          </div>
          <div v-if="scenario.userProfile.length" class="rounded-lg border bg-card">
            <p class="border-b px-4 py-2.5 text-xs font-medium text-muted-foreground">
              USER.md · {{ scenario.userProfile.length }} entries
            </p>
            <ul class="divide-y text-sm">
              <li
                v-for="(entry, index) in scenario.userProfile"
                :key="index"
                class="px-4 py-2.5 text-pretty"
              >
                {{ entry }}
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="tasks-heading" class="space-y-3">
        <h2 id="tasks-heading" class="text-base">Tasks</h2>
        <div class="overflow-hidden rounded-lg border bg-card">
          <SuiteTaskTable :tasks="suite.data.value.tasks" />
        </div>
      </section>
    </template>
  </PageBody>
</template>
