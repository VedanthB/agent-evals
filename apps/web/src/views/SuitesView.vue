<script setup lang="ts">
import { computed, ref } from 'vue';
import { ArrowRight, FileQuestion, FolderPlus, ListChecks, Plus } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import SearchInput from '@/components/common/SearchInput.vue';
import TabNav from '@/components/common/TabNav.vue';
import TableSkeleton from '@/components/common/TableSkeleton.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import SuiteSection from '@/components/tasks/SuiteSection.vue';
import SuiteTaskTable from '@/components/tasks/SuiteTaskTable.vue';
import TaskFilePreview from '@/components/tasks/TaskFilePreview.vue';
import { useTaskCatalog, type SuiteCatalogEntry } from '@/components/tasks/task-catalog';
import { taskMatches } from '@/components/tasks/task-tags';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { taskPath } from '@/lib/paths';
import { sampleSuite, suiteDisplayName } from '@/lib/display-names';
import { useTask } from '@/lib/queries';
import { useQueryParam } from '@/lib/route-state';

const { suites, tasks, isPending, error, retry, historyPending, historyError } = useTaskCatalog();
const view = useQueryParam('view', 'suites', ['suites', 'tasks']);
const search = ref('');
const term = computed(() => search.value.trim().toLowerCase());
const matchingSuites = computed<
  { suite: SuiteCatalogEntry; matchingTasks?: SuiteCatalogEntry['tasks'] }[]
>(() => {
  if (!term.value) return suites.value.map((suite) => ({ suite }));
  return suites.value.flatMap((suite) => {
    const { id, name, description } = suite.definition;
    if (
      [id, suiteDisplayName(id, name), sampleSuite(id)?.purpose ?? description].some((text) =>
        text.toLowerCase().includes(term.value),
      )
    )
      return [{ suite }];

    const matchingTasks = suite.tasks.filter((task) => taskMatches(task, term.value));
    return matchingTasks.length ? [{ suite, matchingTasks }] : [];
  });
});
const matchingTasks = computed(() =>
  [...tasks.value]
    .filter(
      (task) => taskMatches(task, term.value) || task.suiteName.toLowerCase().includes(term.value),
    )
    .sort((a, b) => a.title.localeCompare(b.title)),
);
const visibleCount = computed(() =>
  view.value === 'suites' ? matchingSuites.value.length : matchingTasks.value.length,
);
const catalogTabs = computed(() => [
  { value: 'suites', label: 'Suites', count: suites.value.length },
  { value: 'tasks', label: 'All tasks', count: tasks.value.length },
]);

const exampleId = 'agency-core/normalise-phones';
const example = computed(() => tasks.value.find((task) => task.id === exampleId));
const exampleDefinition = useTask(() => (example.value?.source === 'file' ? exampleId : ''));
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Tasks' }]"
    title="Tasks"
    description="Suites group related tasks. Open any task to see the prompt, starting files, and pass rules."
  >
    <template #actions>
      <Button variant="outline" as-child>
        <RouterLink :to="{ name: 'suite-new' }"><FolderPlus /> Create suite</RouterLink>
      </Button>
      <Button as-child
        ><RouterLink to="/suites/new-task"><Plus /> Add task</RouterLink></Button
      >
    </template>
  </PageHeader>

  <PageBody>
    <ErrorState v-if="error" what="the task catalog" :error="error" @retry="retry()" />
    <TableSkeleton v-else-if="isPending" :columns="2" :rows="6" />
    <template v-else>
      <section aria-label="Task catalog">
        <Tabs v-model="view" class="gap-4">
          <TabNav id="task-catalog" :tabs="catalogTabs" />
          <div
            v-if="suites.length"
            class="flex min-w-0 flex-wrap items-center justify-between gap-3"
          >
            <SearchInput
              v-model="search"
              label="Search tasks and suites"
              placeholder="Search tasks and suites…"
            />
            <p v-if="term" class="text-sm text-muted-foreground tabular-nums" role="status">
              {{ visibleCount }} {{ visibleCount === 1 ? 'match' : 'matches' }}
            </p>
          </div>
          <TabsContent :value="view">
            <Empty
              v-if="!suites.length || (!term && !visibleCount)"
              class="rounded-xl border border-dashed bg-card py-12"
            >
              <EmptyHeader>
                <EmptyMedia variant="icon"><ListChecks /></EmptyMedia>
                <EmptyTitle>{{ view === 'suites' ? 'No suites yet' : 'No tasks yet' }}</EmptyTitle>
                <EmptyDescription>
                  Add a task with a prompt and grading rules. You can create its suite as you go.
                </EmptyDescription>
              </EmptyHeader>
              <Button variant="outline" as-child
                ><RouterLink to="/suites/new-task">Add a task</RouterLink></Button
              >
            </Empty>
            <Empty v-else-if="!visibleCount" class="rounded-xl border border-dashed bg-card py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon"><FileQuestion /></EmptyMedia>
                <EmptyTitle>No matching {{ view === 'suites' ? 'suites' : 'tasks' }}</EmptyTitle>
                <EmptyDescription>Try another task name, suite name or tag.</EmptyDescription>
              </EmptyHeader>
              <Button variant="outline" @click="search = ''">Clear search</Button>
            </Empty>
            <div
              v-else-if="view === 'suites'"
              class="divide-y overflow-hidden rounded-xl border bg-card"
            >
              <SuiteSection
                v-for="{ suite, matchingTasks: matches } in matchingSuites"
                :key="suite.definition.id"
                :suite="suite"
                :matching-tasks="matches"
                :show-evidence="!historyPending && !historyError"
              />
            </div>
            <div v-else class="overflow-hidden rounded-xl border bg-card">
              <SuiteTaskTable :tasks="matchingTasks" show-suite />
            </div>
          </TabsContent>
        </Tabs>
      </section>

      <section
        v-if="example && view === 'suites' && !term"
        aria-labelledby="task-example"
        class="grid min-w-0 items-start gap-4 rounded-xl border bg-subtle p-4 sm:p-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]"
      >
        <div class="min-w-0">
          <h2 id="task-example" class="text-base">See how a task works</h2>
          <p class="mt-1 max-w-[48ch] text-pretty text-muted-foreground">
            Open a worked example with a fictional contact export and a check for the standardised
            phone numbers.
          </p>
          <Button variant="outline" size="sm" class="mt-3" as-child>
            <RouterLink :to="taskPath(example.id)">Open CSV task <ArrowRight /></RouterLink>
          </Button>
        </div>
        <TaskFilePreview
          v-if="exampleDefinition.data.value"
          :files="exampleDefinition.data.value.files.fixtures"
          :max-rows="3"
          preview-only
        />
      </section>
    </template>
  </PageBody>
</template>
