<script setup lang="ts">
import { computed, ref } from 'vue';
import { ArrowRight, FileQuestion, FolderPlus, ListChecks, Plus } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import SearchInput from '@/components/common/SearchInput.vue';
import TableSkeleton from '@/components/common/TableSkeleton.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import SuiteSection from '@/components/tasks/SuiteSection.vue';
import TaskFilePreview from '@/components/tasks/TaskFilePreview.vue';
import { useTaskCatalog } from '@/components/tasks/task-catalog';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { taskPath } from '@/lib/paths';
import { sampleSuite, suiteDisplayName } from '@/lib/display-names';
import { useTask } from '@/lib/queries';

const { suites, tasks, isPending, error, retry } = useTaskCatalog();
const search = ref('');
const matchingSuites = computed(() => {
  const term = search.value.trim().toLowerCase();
  if (!term) return suites.value;
  return suites.value.flatMap((suite) => {
    const { id, name, description } = suite.definition;
    if (
      [id, suiteDisplayName(id, name), sampleSuite(id)?.purpose ?? description].some((text) =>
        text.toLowerCase().includes(term),
      )
    )
      return [suite];

    const matches = suite.tasks.filter((task) =>
      [task.title, task.id, ...task.tags].some((text) => text.toLowerCase().includes(term)),
    );
    return matches.length ? [{ ...suite, tasks: matches }] : [];
  });
});
const matchingTaskCount = computed(() =>
  matchingSuites.value.reduce((sum, suite) => sum + suite.tasks.length, 0),
);

const exampleId = 'agency-core/normalise-phones';
const example = computed(() => tasks.value.find((task) => task.id === exampleId));
const exampleDefinition = useTask(() => (example.value?.source === 'file' ? exampleId : ''));
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Tasks' }]"
    title="Tasks"
    description="A task tells Hermes what to do and how we check its work. A suite groups the tasks you want to run together."
  >
    <template #actions>
      <Button as-child
        ><RouterLink to="/suites/new-task"><Plus /> Add task</RouterLink></Button
      >
    </template>
  </PageHeader>

  <PageBody>
    <ErrorState v-if="error" what="the task catalog" :error="error" @retry="retry()" />
    <TableSkeleton v-else-if="isPending" :columns="2" :rows="6" />
    <template v-else>
      <section class="space-y-3" aria-labelledby="task-suites">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="task-suites" class="text-base">Task suites</h2>
            <p class="mt-0.5 text-sm text-muted-foreground tabular-nums" role="status">
              {{ matchingTaskCount }} {{ matchingTaskCount === 1 ? 'task' : 'tasks' }} in
              {{ matchingSuites.length }} {{ matchingSuites.length === 1 ? 'suite' : 'suites' }}
            </p>
          </div>
          <div class="flex min-w-0 flex-wrap items-center gap-2">
            <SearchInput
              v-if="suites.length"
              v-model="search"
              label="Search tasks and suites"
              placeholder="Search tasks and suites…"
            />
            <Button variant="outline" size="sm" as-child>
              <RouterLink :to="{ name: 'suite-new' }">
                <FolderPlus aria-hidden="true" /> Create suite
              </RouterLink>
            </Button>
          </div>
        </div>
        <Empty v-if="!suites.length" class="rounded-lg border border-dashed bg-card py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon"><ListChecks /></EmptyMedia>
            <EmptyTitle>No tasks yet</EmptyTitle>
            <EmptyDescription
              >Start with Add task. You can create its suite as you go.</EmptyDescription
            >
          </EmptyHeader>
        </Empty>
        <Empty
          v-else-if="matchingSuites.length === 0"
          class="rounded-lg border border-dashed bg-card py-12"
        >
          <EmptyHeader>
            <EmptyMedia variant="icon"><FileQuestion /></EmptyMedia>
            <EmptyTitle>No matching tasks or suites</EmptyTitle>
            <EmptyDescription>Search by a task name, suite name or tag.</EmptyDescription>
          </EmptyHeader>
        </Empty>
        <div v-else class="divide-y overflow-hidden rounded-xl border bg-card">
          <SuiteSection
            v-for="suite in matchingSuites"
            :key="suite.definition.id"
            :suite="suite"
            :show-tasks="Boolean(search.trim())"
          />
        </div>
      </section>

      <section
        v-if="example && !search.trim()"
        aria-labelledby="task-example"
        class="grid min-w-0 items-start gap-4 rounded-xl border bg-subtle p-4 sm:p-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]"
      >
        <div class="min-w-0">
          <h2 id="task-example" class="text-base">See how a task works</h2>
          <p class="mt-1 max-w-[48ch] text-pretty text-muted-foreground">
            This task asks Hermes to standardise phone numbers. Its fictional CSV is copied into
            each attempt, and the grader checks the resulting file.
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
