<script setup lang="ts">
import { computed } from 'vue';
import { ArrowUpRight, FileQuestion, FlaskConical } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import TabNav from '@/components/common/TabNav.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import FileBrowser from '@/components/runs/FileBrowser.vue';
import TaskDetails from '@/components/tasks/TaskDetails.vue';
import TaskFilePreview from '@/components/tasks/TaskFilePreview.vue';
import { useTaskCatalog } from '@/components/tasks/task-catalog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { taskPath } from '@/lib/paths';
import { suiteDisplayName } from '@/lib/display-names';
import { useExperimentDefinition, useExperimentTask, useTask } from '@/lib/queries';
import { useQueryParam } from '@/lib/route-state';

const props = defineProps<{ suiteId: string; taskSlug: string }>();
const taskId = computed(() => `${props.suiteId}/${props.taskSlug}`);
const experimentId = useQueryParam('experiment', '');
const { tasks, suites, isPending, error, retry, historyPending, historyError, retryHistory } =
  useTaskCatalog(() => !experimentId.value);
const record = computed(() => tasks.value.find(({ id }) => id === taskId.value));
const suite = computed(() =>
  suites.value.find(({ definition }) => definition.id === props.suiteId),
);
const version = computed(() =>
  record.value?.source === 'snapshot' ? record.value.versions[0] : undefined,
);
const snapshotId = computed(() => experimentId.value || version.value?.experiment.id || '');
const currentId = computed(() =>
  record.value && record.value.source !== 'snapshot' && !snapshotId.value ? taskId.value : '',
);
const current = useTask(currentId);
const snapshot = useExperimentTask(snapshotId, taskId);
const snapshotDefinition = useExperimentDefinition(snapshotId);
const task = computed(() => (snapshotId.value ? snapshot.data.value : current.data.value));
const taskError = computed(() => (snapshotId.value ? snapshot.error.value : current.error.value));
const retryTask = () => (snapshotId.value ? snapshot.refetch() : current.refetch());
const pending = computed(() =>
  snapshotId.value
    ? snapshot.isPending.value
    : isPending.value ||
      (!record.value && historyPending.value) ||
      (Boolean(currentId.value) && current.isPending.value),
);
const suiteName = computed(() =>
  suiteDisplayName(
    props.suiteId,
    snapshotDefinition.data.value?.suite.definition.name ?? suite.value?.definition.name ?? 'Suite',
  ),
);
const timeout = computed(
  () =>
    task.value?.definition.limits.timeoutSeconds ??
    (snapshotId.value
      ? snapshotDefinition.data.value?.suite.definition.defaults.timeoutSeconds
      : suite.value?.definition.defaults.timeoutSeconds),
);
const title = computed(
  () => task.value?.title ?? version.value?.title ?? record.value?.title ?? 'Task',
);
const taskFolder = computed(() => `suites/${props.suiteId}/tasks/${props.taskSlug}`);
const syntheticSuiteIds = ['agency-core', 'agency-memory', 'agency-skills'];
const isBundledExample = computed(
  () => record.value?.source === 'file' && syntheticSuiteIds.includes(props.suiteId),
);
const canPlan = computed(() => record.value?.source !== 'snapshot' && Boolean(currentId.value));

type FileTab = 'fixtures' | 'checks' | 'solution';
const files = useQueryParam<FileTab>('files', 'fixtures', ['fixtures', 'checks', 'solution']);
const fileTabs = [
  { value: 'fixtures', label: 'Inputs' },
  { value: 'solution', label: 'Expected output' },
  { value: 'checks', label: 'Check code' },
];
</script>

<template>
  <PageHeader
    :crumbs="[
      { label: 'Tasks', to: '/suites' },
      { label: suiteName, to: `/suites/${suiteId}` },
      { label: title },
    ]"
    :title="pending ? undefined : title"
    :loading="pending"
  >
    <template v-if="task" #meta>
      <Badge v-if="record?.source === 'ui'" variant="secondary">Local task</Badge>
      <Badge v-if="snapshotId" variant="outline">Experiment snapshot</Badge>
      <span v-if="task.definition.tags.length">{{ task.definition.tags.join(' · ') }}</span>
      <span v-if="timeout" class="tabular-nums">{{ timeout }} s time limit</span>
    </template>
    <template v-if="task && canPlan" #actions>
      <Button as-child>
        <RouterLink :to="{ path: '/experiments/new', query: { suite: suiteId, task: taskId } }"
          ><FlaskConical /> Plan with this task</RouterLink
        >
      </Button>
    </template>
    <template v-else-if="task && snapshotId" #actions>
      <Button v-if="record && record.source !== 'snapshot'" variant="outline" as-child
        ><RouterLink :to="taskPath(taskId)">View current task</RouterLink></Button
      >
      <Button variant="outline" as-child>
        <RouterLink
          :to="{ path: `/experiments/${snapshotId}`, query: { tab: 'tasks', focusTask: taskId } }"
          >Open experiment</RouterLink
        >
      </Button>
    </template>
  </PageHeader>

  <PageBody>
    <ErrorState
      v-if="error && !experimentId"
      what="the task catalog"
      :error="error"
      @retry="retry()"
    />
    <ErrorState v-else-if="taskError" what="this task" :error="taskError" @retry="retryTask()" />
    <ErrorState
      v-else-if="!task && historyError && !experimentId && !record"
      what="experiment snapshots"
      :error="historyError"
      @retry="retryHistory()"
    />
    <div v-else-if="pending" class="grid gap-4" aria-busy="true" aria-label="Loading task">
      <Skeleton class="h-40 w-full" />
      <Skeleton class="h-64 w-full" />
    </div>
    <template v-else-if="task">
      <TaskDetails :definition="task.definition">
        <template #after-prompt>
          <section aria-label="Task files" class="min-w-0 space-y-3">
            <Tabs v-model="files" class="gap-3">
              <div class="overflow-x-auto">
                <TabNav id="task-files" :tabs="fileTabs" class="min-w-max" />
              </div>
              <TabsContent value="fixtures" class="space-y-3">
                <div class="space-y-1">
                  <h2 class="text-base">Starting files</h2>
                  <p class="text-sm text-pretty text-muted-foreground">
                    <template v-if="snapshotId">
                      These are the files saved with this experiment and copied into each trial.
                    </template>
                    <template v-else-if="record?.source === 'ui'">
                      The author added this data when creating the task. The runner copies it into
                      each trial’s workspace.
                    </template>
                    <template v-else-if="isBundledExample">
                      The benchmark uses fictional sample data stored in the repository. Each trial
                      receives a fresh copy.
                    </template>
                    <template v-else>
                      Each trial starts with the files saved in this task definition.
                    </template>
                  </p>
                  <p
                    v-if="!snapshotId && record?.source === 'file'"
                    class="font-mono text-xs break-all text-muted-foreground"
                  >
                    {{ taskFolder }}/fixtures/
                  </p>
                </div>
                <TaskFilePreview
                  :key="task.contentHash"
                  :files="task.files.fixtures"
                  empty-text="The agent started with an empty workspace."
                />
              </TabsContent>
              <TabsContent value="solution" class="space-y-3">
                <div class="space-y-1">
                  <h2 class="text-base">Reference solution</h2>
                  <p class="text-sm text-pretty text-muted-foreground">
                    These are examples of the files or reply a passing agent should produce.
                  </p>
                </div>
                <TaskFilePreview
                  v-if="Object.keys(task.files.solution).length || !task.definition.referenceAnswer"
                  :key="task.contentHash"
                  :files="task.files.solution"
                  empty-text="This task has no reference files."
                />
                <div v-if="task.definition.referenceAnswer" class="space-y-2">
                  <h3 class="text-sm">Example final reply</h3>
                  <p
                    class="rounded-lg border bg-card px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap"
                  >
                    {{ task.definition.referenceAnswer }}
                  </p>
                </div>
              </TabsContent>
              <TabsContent value="checks" class="space-y-3">
                <div class="space-y-1">
                  <h2 class="text-base">Check scripts</h2>
                  <p class="text-sm text-pretty text-muted-foreground">
                    The platform adds these scripts after the agent stops, then grades the files and
                    the final reply.
                  </p>
                </div>
                <FileBrowser
                  :key="task.contentHash"
                  :files="task.files.checks"
                  empty-text="This task uses built-in checks. It has no scripts."
                />
              </TabsContent>
            </Tabs>
          </section>
        </template>
      </TaskDetails>

      <section
        v-if="record && !experimentId"
        aria-labelledby="task-experiments"
        class="rounded-lg border bg-card"
      >
        <div class="space-y-1 border-b px-5 py-4">
          <h2 id="task-experiments" class="text-base">Experiments using this task</h2>
          <p class="text-sm text-muted-foreground">
            Each comparison saves the task version it runs. Open an experiment to see how its agents
            scored.
          </p>
        </div>
        <ErrorState
          v-if="historyError"
          class="m-3"
          what="experiment snapshots"
          :error="historyError"
          @retry="retryHistory()"
        />
        <Skeleton v-else-if="historyPending" class="m-4 h-10 max-w-sm" />
        <p v-else-if="!record.versions.length" class="px-5 py-4 text-sm text-muted-foreground">
          This task is available for planning. It has no paid runs yet.
        </p>
        <ul v-else class="divide-y">
          <li
            v-for="{ experiment, contentHash } in record.versions"
            :key="experiment.id"
            class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5 py-2.5"
          >
            <RouterLink
              :to="{ path: `/experiments/${experiment.id}`, query: { tab: 'tasks' } }"
              class="inline-flex min-h-6 items-center gap-1.5 text-sm font-medium text-primary-strong hover:underline"
            >
              {{ experiment.name }} <ArrowUpRight class="size-3.5 shrink-0" aria-hidden="true" />
            </RouterLink>
            <Badge v-if="experiment.id === version?.experiment.id" variant="secondary"
              >Snapshot shown</Badge
            >
            <Button
              v-else-if="!version || contentHash !== version.contentHash"
              variant="outline"
              size="sm"
              as-child
            >
              <RouterLink
                :to="{
                  path: taskPath(record.id),
                  query: {
                    experiment: experiment.id,
                    files: files === 'fixtures' ? undefined : files,
                  },
                }"
              >
                View snapshot
              </RouterLink>
            </Button>
          </li>
        </ul>
      </section>
    </template>
    <Empty v-else class="rounded-lg border border-dashed bg-card py-12">
      <EmptyHeader>
        <EmptyMedia variant="icon"><FileQuestion /></EmptyMedia>
        <EmptyTitle>Task unavailable</EmptyTitle>
        <EmptyDescription>{{
          experimentId
            ? 'The requested experiment snapshot is unavailable.'
            : 'Choose a task from the catalog.'
        }}</EmptyDescription>
      </EmptyHeader>
      <Button variant="outline" as-child
        ><RouterLink to="/suites">Back to Tasks</RouterLink></Button
      >
    </Empty>
  </PageBody>
</template>
