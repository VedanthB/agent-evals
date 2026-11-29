<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ArrowRight, ChevronDown, FlaskConical, ListChecks, Plus } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import SearchInput from '@/components/common/SearchInput.vue';
import TabNav from '@/components/common/TabNav.vue';
import TableSkeleton from '@/components/common/TableSkeleton.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import PaidEvidenceList from '@/components/tasks/PaidEvidenceList.vue';
import SuiteTaskTable from '@/components/tasks/SuiteTaskTable.vue';
import { useTaskCatalog } from '@/components/tasks/task-catalog';
import { taskMatches, taskTagLabel } from '@/components/tasks/task-tags';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { sampleSuite, suiteDisplayName } from '@/lib/display-names';
import { useQueryParam } from '@/lib/route-state';

const props = defineProps<{ id: string }>();
const { suites, isPending, error, retry, historyPending, historyError, retryHistory } =
  useTaskCatalog({ includeInternal: true });
const suite = computed(() => suites.value.find(({ definition }) => definition.id === props.id));
const pending = computed(() => isPending.value || (!suite.value && historyPending.value));
const name = computed(() =>
  suite.value ? suiteDisplayName(props.id, suite.value.definition.name) : 'Suite',
);
const currentTasks = computed(
  () => suite.value?.tasks.filter((task) => task.source !== 'snapshot') ?? [],
);
const addTask = computed(() => ({ name: 'task-new', query: { suite: props.id } }));
const plan = computed(() => ({ name: 'experiment-new', query: { suite: props.id } }));
const scenario = computed(() => suite.value?.definition.scenario);
const memoryFiles = computed(() =>
  [
    { name: 'MEMORY.md', entries: scenario.value?.memory ?? [] },
    { name: 'USER.md', entries: scenario.value?.userProfile ?? [] },
  ].filter(({ entries }) => entries.length > 0),
);

const route = useRoute();
const tab = useQueryParam('tab', 'tasks', ['tasks', 'experiments']);
const memoryOpen = ref(route.query.tab === 'setup');
const search = ref('');
const workflow = ref('all');
watch(
  () => props.id,
  () => {
    search.value = '';
    workflow.value = 'all';
  },
);
const workflows = computed(() =>
  [
    ...new Set(
      suite.value?.tasks.flatMap((task) => task.tags.filter((tag) => tag.startsWith('family-'))),
    ),
  ].sort((a, b) => taskTagLabel(a).localeCompare(taskTagLabel(b))),
);
const visibleTasks = computed(() =>
  (suite.value?.tasks ?? []).filter(
    (task) =>
      (workflow.value === 'all' || task.tags.includes(workflow.value)) &&
      taskMatches(task, search.value.trim().toLowerCase()),
  ),
);
const tabs = computed(() => [
  { value: 'tasks', label: 'Tasks', count: suite.value?.tasks.length },
  {
    value: 'experiments',
    label: 'Experiments',
    count: historyPending.value || historyError.value ? undefined : suite.value?.experiments.length,
  },
]);
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Tasks', to: '/suites' }, { label: name }]"
    :title="pending ? undefined : name"
    :description="suite ? (sampleSuite(id)?.purpose ?? suite.definition.description) : undefined"
    :loading="pending"
  >
    <template v-if="suite" #meta>
      <Badge variant="outline">{{
        suite.source === 'ui'
          ? 'Local suite'
          : suite.source === 'snapshot'
            ? 'Archived suite'
            : 'Included suite'
      }}</Badge>
      <span class="tabular-nums"
        >{{ suite.definition.defaults.timeoutSeconds }} s per trial by default</span
      >
    </template>
    <template v-if="suite && suite.source !== 'snapshot'" #actions>
      <Button v-if="currentTasks.length" variant="outline" as-child>
        <RouterLink :to="plan"><FlaskConical /> Plan experiment</RouterLink>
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
      <Collapsible v-model:open="memoryOpen" class="rounded-lg border bg-card">
        <div class="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 sm:px-5">
          <div class="min-w-0 max-w-[70ch] space-y-1">
            <h2 class="text-base">How Hermes uses this suite</h2>
            <p class="text-sm text-muted-foreground">
              An experiment selects tasks from this suite. In each trial, Hermes starts with one
              task’s prompt and input files, in a fresh workspace.
            </p>
            <p v-if="!memoryFiles.length" class="text-sm text-muted-foreground">
              The suite supplies no starting memory.
            </p>
          </div>
          <CollapsibleTrigger v-if="memoryFiles.length" as-child>
            <Button variant="outline" size="sm" class="group">
              Starting memory
              <ChevronDown class="transition-transform group-data-[state=open]:rotate-180" />
            </Button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent v-if="memoryFiles.length" class="border-t">
          <p class="px-4 py-3 text-sm text-muted-foreground sm:px-5">
            Hermes loads these saved facts into each trial for setups with memory enabled.
          </p>
          <section v-for="file in memoryFiles" :key="file.name">
            <h3
              class="border-y bg-subtle px-4 py-2.5 font-mono text-xs text-muted-foreground sm:px-5"
            >
              {{ file.name }} · {{ file.entries.length }} entries
            </h3>
            <ul class="max-h-72 divide-y overflow-y-auto">
              <li v-for="(entry, index) in file.entries" :key="index" class="px-4 py-2.5 sm:px-5">
                {{ entry }}
              </li>
            </ul>
          </section>
        </CollapsibleContent>
      </Collapsible>
      <Tabs v-model="tab" class="gap-4">
        <TabNav id="suite-sections" :tabs="tabs" />
        <TabsContent value="tasks" class="space-y-3">
          <div v-if="suite.tasks.length" class="flex flex-wrap items-center justify-between gap-3">
            <h2 class="sr-only">Tasks in this suite</h2>
            <div class="flex flex-wrap items-center gap-2">
              <SearchInput
                v-model="search"
                label="Search tasks in this suite"
                placeholder="Search this suite…"
              />
              <Select v-if="workflows.length > 1" v-model="workflow">
                <SelectTrigger aria-label="Filter by workflow" class="h-8 w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All workflows</SelectItem>
                  <SelectItem v-for="tag in workflows" :key="tag" :value="tag">{{
                    taskTagLabel(tag)
                  }}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <p
              v-if="search || workflow !== 'all'"
              role="status"
              class="text-sm text-muted-foreground tabular-nums"
            >
              {{ visibleTasks.length }} of {{ suite.tasks.length }} tasks
            </p>
          </div>
          <div v-if="visibleTasks.length" class="overflow-hidden rounded-xl border bg-card">
            <SuiteTaskTable :tasks="visibleTasks" />
          </div>
          <Empty v-else class="rounded-xl border border-dashed bg-card py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon"><ListChecks /></EmptyMedia>
              <EmptyTitle>{{
                suite.tasks.length ? 'No matching tasks' : 'No tasks in this suite yet'
              }}</EmptyTitle>
              <EmptyDescription>
                {{
                  suite.tasks.length
                    ? 'Try a different workflow or search term.'
                    : 'Add a prompt, any starting files and the grading rules for the first task.'
                }}
              </EmptyDescription>
            </EmptyHeader>
            <Button
              v-if="suite.tasks.length"
              variant="outline"
              @click="
                search = '';
                workflow = 'all';
              "
              >Clear filters</Button
            >
            <Button v-else-if="suite.source !== 'snapshot'" variant="outline" as-child>
              <RouterLink :to="addTask"><Plus aria-hidden="true" /> Add first task</RouterLink>
            </Button>
          </Empty>
        </TabsContent>

        <TabsContent value="experiments" class="space-y-3">
          <div v-if="suite.experiments.length">
            <h2 class="text-base">Experiments using this suite</h2>
            <p class="mt-1 text-sm text-muted-foreground">
              Each comparison ran the same selected tasks with two agent setups and saved the exact
              task versions.
            </p>
          </div>
          <TableSkeleton v-if="historyPending" :rows="2" :columns="2" />
          <ErrorState
            v-else-if="historyError"
            what="experiments"
            :error="historyError"
            @retry="retryHistory()"
          />
          <PaidEvidenceList v-else-if="suite.experiments.length" :experiments="suite.experiments" />
          <Empty v-else class="rounded-xl border border-dashed bg-card py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon"><FlaskConical /></EmptyMedia>
              <EmptyTitle>No experiment results yet</EmptyTitle>
              <EmptyDescription>
                Results appear here when an experiment uses tasks from this suite.
              </EmptyDescription>
            </EmptyHeader>
            <Button v-if="currentTasks.length" variant="outline" as-child>
              <RouterLink :to="plan">Plan with this suite <ArrowRight /></RouterLink>
            </Button>
          </Empty>
        </TabsContent>
      </Tabs>
    </template>
    <ErrorState
      v-else-if="historyError"
      what="archived suites"
      :error="historyError"
      @retry="retryHistory()"
    />
    <Empty v-else class="rounded-xl border border-dashed bg-card py-12">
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
