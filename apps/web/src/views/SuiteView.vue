<script setup lang="ts">
import { computed } from 'vue';
import {
  BrainCircuit,
  ChevronDown,
  ChevronRight,
  FlaskConical,
  ListChecks,
  Plus,
} from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import TableSkeleton from '@/components/common/TableSkeleton.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import SuiteTaskTable from '@/components/tasks/SuiteTaskTable.vue';
import { useTaskCatalog } from '@/components/tasks/task-catalog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { sampleSuite, suiteDisplayName } from '@/lib/display-names';

const props = defineProps<{ id: string }>();
const { suites, isPending, error, retry, historyPending, historyError, retryHistory } =
  useTaskCatalog();
const suite = computed(() => suites.value.find(({ definition }) => definition.id === props.id));
const pending = computed(() => isPending.value || (!suite.value && historyPending.value));
const name = computed(() =>
  suite.value ? suiteDisplayName(props.id, suite.value.definition.name) : 'Suite',
);
const currentTasks = computed(
  () => suite.value?.tasks.filter((task) => task.source !== 'snapshot') ?? [],
);
const addTask = computed(() => ({ name: 'task-new', query: { suite: props.id } }));
const scenario = computed(() => suite.value?.definition.scenario);
const memoryFiles = computed(() =>
  [
    { name: 'MEMORY.md', entries: scenario.value?.memory ?? [] },
    { name: 'USER.md', entries: scenario.value?.userProfile ?? [] },
  ].filter(({ entries }) => entries.length > 0),
);
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Tasks', to: '/suites' }, { label: name }]"
    :title="pending ? undefined : name"
    :description="suite ? (sampleSuite(id)?.purpose ?? suite.definition.description) : undefined"
    :loading="pending"
  >
    <template v-if="suite" #meta>
      <Badge v-if="suite.source === 'ui'" variant="outline">Local suite</Badge>
      <Badge v-else-if="suite.source === 'snapshot'" variant="outline">Archived suite</Badge>
      <Badge v-else-if="sampleSuite(id)" variant="outline">Included example</Badge>
      <span class="tabular-nums"
        >{{ suite.tasks.length }} {{ suite.tasks.length === 1 ? 'task' : 'tasks' }}</span
      >
      <span class="tabular-nums"
        >{{ suite.definition.defaults.timeoutSeconds }} s default time limit</span
      >
    </template>
    <template v-if="suite && suite.source !== 'snapshot' && suite.tasks.length" #actions>
      <Button v-if="currentTasks.length" variant="outline" as-child>
        <RouterLink :to="{ path: '/experiments/new', query: { suite: id } }"
          ><FlaskConical /> Plan with suite</RouterLink
        >
      </Button>
      <Button as-child>
        <RouterLink :to="addTask"><Plus /> Add task</RouterLink>
      </Button>
    </template>
  </PageHeader>

  <PageBody>
    <ErrorState v-if="error" what="the task catalog" :error="error" @retry="retry()" />
    <TableSkeleton v-else-if="pending" :columns="2" />
    <template v-else-if="suite">
      <div class="grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section aria-labelledby="suite-tasks" class="min-w-0 space-y-3">
          <div class="space-y-1">
            <h2 id="suite-tasks" class="text-base">Tasks in this suite</h2>
            <p class="text-sm text-muted-foreground">
              Open a task to read its prompt, see the input files and understand how it’s graded.
            </p>
          </div>
          <div v-if="suite.tasks.length" class="overflow-hidden rounded-lg border bg-card">
            <SuiteTaskTable :tasks="suite.tasks" />
          </div>
          <Empty v-else class="rounded-lg border border-dashed bg-card py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon"><ListChecks /></EmptyMedia>
              <EmptyTitle>Ready for the first task</EmptyTitle>
              <EmptyDescription>
                Write the prompt, add any starting files and define what should pass.
              </EmptyDescription>
            </EmptyHeader>
            <Button as-child
              ><RouterLink :to="addTask"
                ><Plus aria-hidden="true" /> Add first task</RouterLink
              ></Button
            >
          </Empty>
        </section>

        <div class="min-w-0 space-y-4">
          <Collapsible class="rounded-lg border bg-card">
            <section aria-labelledby="hermes-context" class="space-y-3 px-5 py-4">
              <h2 id="hermes-context" class="flex items-center gap-2 text-base">
                <BrainCircuit class="size-4 text-primary-strong" aria-hidden="true" /> How Hermes
                uses this suite
              </h2>
              <div class="space-y-2 text-sm text-muted-foreground">
                <p>
                  Each trial starts a fresh Hermes session with the selected task’s prompt and input
                  files.
                </p>
                <p v-if="memoryFiles.length">
                  Hermes loads this suite’s starting facts for setups with memory enabled. Every
                  trial starts from the saved facts.
                </p>
                <p v-else>Memory-enabled setups start with empty memory for tasks in this suite.</p>
              </div>
              <CollapsibleTrigger v-if="memoryFiles.length" as-child>
                <Button variant="outline" size="sm" class="group">
                  View starting memory
                  <ChevronDown
                    aria-hidden="true"
                    class="transition-transform group-data-[state=open]:rotate-180"
                  />
                </Button>
              </CollapsibleTrigger>
            </section>
            <CollapsibleContent
              class="max-h-96 overflow-y-auto border-t data-[state=closed]:hidden"
            >
              <div v-for="file in memoryFiles" :key="file.name" class="min-w-0 bg-card">
                <h3
                  class="border-b bg-subtle px-5 py-3 font-mono text-xs font-medium text-muted-foreground"
                >
                  {{ file.name }} · {{ file.entries.length }} entries
                </h3>
                <ul class="divide-y text-sm">
                  <li
                    v-for="(entry, index) in file.entries"
                    :key="index"
                    class="px-5 py-2.5 text-pretty"
                  >
                    {{ entry }}
                  </li>
                </ul>
              </div>
            </CollapsibleContent>
          </Collapsible>

          <section aria-labelledby="suite-experiments" class="rounded-lg border bg-card">
            <div class="space-y-1 border-b px-5 py-4">
              <h2 id="suite-experiments" class="text-base">Paid experiments</h2>
              <p class="text-sm text-muted-foreground">
                Each report shows how two agent setups did on these tasks.
              </p>
            </div>
            <TableSkeleton v-if="historyPending" :rows="2" :columns="1" />
            <ErrorState
              v-else-if="historyError"
              class="m-3"
              what="paid experiments"
              :error="historyError"
              @retry="retryHistory()"
            />
            <p
              v-else-if="!suite.experiments.length"
              class="px-5 py-4 text-sm text-muted-foreground"
            >
              This suite has no paid runs yet.
            </p>
            <ul v-else class="divide-y">
              <li v-for="experiment in suite.experiments" :key="experiment.id">
                <RouterLink
                  :to="{ path: `/experiments/${experiment.id}`, query: { tab: 'tasks' } }"
                  class="flex min-h-11 items-center justify-between gap-3 px-5 py-2.5 text-sm font-medium hover:bg-muted hover:text-primary-strong"
                >
                  {{ experiment.name }} <ChevronRight class="size-4 shrink-0" aria-hidden="true" />
                </RouterLink>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </template>
    <Empty v-else class="rounded-lg border border-dashed bg-card py-12">
      <EmptyHeader>
        <EmptyMedia variant="icon"><ListChecks /></EmptyMedia>
        <EmptyTitle>Suite unavailable</EmptyTitle>
        <EmptyDescription>Choose an available suite from the task catalog.</EmptyDescription>
      </EmptyHeader>
      <Button variant="outline" as-child
        ><RouterLink to="/suites">Back to Tasks</RouterLink></Button
      >
    </Empty>
  </PageBody>
</template>
