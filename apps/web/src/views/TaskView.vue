<script setup lang="ts">
import { computed } from 'vue';
import { ArrowRight, FileQuestion, FlaskConical } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import PromptContent from '@/components/common/PromptContent.vue';
import TabNav from '@/components/common/TabNav.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import FileBrowser from '@/components/runs/FileBrowser.vue';
import PaidEvidenceList from '@/components/tasks/PaidEvidenceList.vue';
import TaskFilePreview from '@/components/tasks/TaskFilePreview.vue';
import TaskGrading from '@/components/tasks/TaskGrading.vue';
import { useTaskCatalog } from '@/components/tasks/task-catalog';
import { taskTagLabel } from '@/components/tasks/task-tags';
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
import { sampleSuite, suiteDisplayName } from '@/lib/display-names';
import { useExperimentDefinition, useExperimentTask, useTask } from '@/lib/queries';
import { useQueryParam } from '@/lib/route-state';

const props = defineProps<{ suiteId: string; taskSlug: string }>();
const taskId = computed(() => `${props.suiteId}/${props.taskSlug}`);
const experimentId = useQueryParam('experiment', '');
const { tasks, suites, isPending, error, retry, historyPending, historyError, retryHistory } =
  useTaskCatalog({ includeHistory: () => !experimentId.value, includeInternal: true });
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
const isBundledExample = computed(
  () => record.value?.source === 'file' && Boolean(sampleSuite(props.suiteId)),
);
const canPlan = computed(() => record.value?.source !== 'snapshot' && Boolean(currentId.value));
const plan = computed(() => ({
  name: 'experiment-new',
  query: { suite: props.suiteId, task: taskId.value },
}));
const inputPaths = computed(() => Object.keys(task.value?.files.fixtures ?? {}));
const checks = computed(() => task.value?.definition.checks ?? []);
const requiredChecks = computed(() => checks.value.filter((check) => check.required).length);
const evidence = computed(() => record.value?.versions.map(({ experiment }) => experiment) ?? []);

type TaskTab = 'prompt' | 'fixtures' | 'checks' | 'solution' | 'experiments';
const querySection = useQueryParam<TaskTab>('files', 'prompt', [
  'prompt',
  'fixtures',
  'solution',
  'checks',
  'experiments',
]);
const section = computed<TaskTab>({
  get: () =>
    experimentId.value && querySection.value === 'experiments' ? 'prompt' : querySection.value,
  set: (value) => {
    querySection.value = value;
  },
});
const tabs = computed(() => [
  { value: 'prompt', label: 'Prompt' },
  { value: 'fixtures', label: 'Inputs' },
  { value: 'solution', label: 'Expected output' },
  { value: 'checks', label: 'Grading' },
  ...(experimentId.value
    ? []
    : [
        {
          value: 'experiments',
          label: 'Experiments',
          count: historyPending.value || historyError.value ? undefined : evidence.value.length,
        },
      ]),
]);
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
      <span v-if="task.definition.tags.length">{{
        task.definition.tags.map(taskTagLabel).join(' · ')
      }}</span>
      <span v-if="timeout" class="tabular-nums">{{ timeout }} s time limit</span>
    </template>
    <template v-if="task && canPlan" #actions>
      <Button as-child>
        <RouterLink :to="plan"><FlaskConical /> Plan with this task</RouterLink>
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
    <Tabs v-else-if="task" v-model="section" class="gap-4">
      <TabNav id="task-sections" :tabs="tabs" wrap />

      <TabsContent value="prompt">
        <div
          class="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(15rem,20rem)]"
        >
          <section class="min-w-0 space-y-3" aria-labelledby="task-prompt">
            <div>
              <h2 id="task-prompt" class="text-base">Task prompt</h2>
              <p class="mt-1 text-sm text-muted-foreground">
                Hermes receives these instructions at the start of each trial.
              </p>
            </div>
            <PromptContent :text="task.definition.prompt" />
          </section>
          <aside class="divide-y rounded-xl border bg-card" aria-label="Task outline">
            <div class="space-y-1 px-4 py-3">
              <Button
                variant="link"
                class="h-auto justify-start px-0 text-left"
                @click="section = 'fixtures'"
              >
                {{ inputPaths.length }} {{ inputPaths.length === 1 ? 'input file' : 'input files' }}
                <ArrowRight />
              </Button>
              <ul v-if="inputPaths.length" class="space-y-1 text-xs text-muted-foreground">
                <li v-for="path in inputPaths" :key="path" class="font-mono wrap-anywhere">
                  {{ path }}
                </li>
              </ul>
              <p v-else class="text-xs text-muted-foreground">
                This task starts with an empty workspace.
              </p>
            </div>
            <div class="space-y-1 px-4 py-3">
              <Button
                variant="link"
                class="h-auto justify-start px-0 text-left"
                @click="section = 'checks'"
              >
                {{ requiredChecks }} required {{ requiredChecks === 1 ? 'check' : 'checks' }}
                <ArrowRight />
              </Button>
              <p class="text-xs text-muted-foreground">
                {{
                  requiredChecks === checks.length
                    ? 'Every check must pass.'
                    : 'Optional checks also contribute to the score.'
                }}
              </p>
            </div>
          </aside>
        </div>
      </TabsContent>

      <TabsContent value="fixtures" class="max-w-6xl space-y-3">
        <div class="space-y-1">
          <h2 class="text-base">Starting files</h2>
          <p class="max-w-[70ch] text-sm text-muted-foreground">
            <template v-if="snapshotId">
              These files were saved with this experiment and copied into each trial.
            </template>
            <template v-else-if="record?.source === 'ui'">
              The task’s author added these files. The runner copies them into each trial’s
              workspace.
            </template>
            <template v-else-if="isBundledExample">
              These fictional sample files come from the repository. Each trial gets a fresh copy.
            </template>
            <template v-else>
              Each trial starts with the files saved in this task definition.
            </template>
          </p>
          <p
            v-if="inputPaths.length && !snapshotId && record?.source === 'file'"
            class="font-mono text-xs wrap-anywhere text-muted-foreground"
          >
            {{ taskFolder }}/fixtures/
          </p>
        </div>
        <TaskFilePreview
          :key="task.contentHash"
          :files="task.files.fixtures"
          empty-text="This task starts with an empty workspace."
        />
      </TabsContent>

      <TabsContent value="solution" class="max-w-6xl space-y-3">
        <div class="space-y-1">
          <h2 class="text-base">Reference solution</h2>
          <p class="text-sm text-muted-foreground">
            Examples of the files or reply a passing agent should produce.
          </p>
        </div>
        <TaskFilePreview
          v-if="Object.keys(task.files.solution).length || !task.definition.referenceAnswer"
          :key="task.contentHash"
          :files="task.files.solution"
          empty-text="This task has no reference files. See Grading for the rules the output must meet."
        />
        <section v-if="task.definition.referenceAnswer" class="space-y-2">
          <h3 class="text-sm">Example final reply</h3>
          <p
            class="rounded-lg border bg-card px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap"
          >
            {{ task.definition.referenceAnswer }}
          </p>
        </section>
      </TabsContent>

      <TabsContent value="checks" class="max-w-6xl space-y-6">
        <TaskGrading :definition="task.definition" />
        <section
          v-if="Object.keys(task.files.checks).length"
          aria-labelledby="task-check-scripts"
          class="space-y-3"
        >
          <h2 id="task-check-scripts" class="text-base">Check scripts</h2>
          <p class="text-sm text-muted-foreground">
            These scripts run against the workspace after Hermes finishes.
          </p>
          <FileBrowser :key="task.contentHash" :files="task.files.checks" />
        </section>
      </TabsContent>

      <TabsContent v-if="!experimentId" value="experiments" class="space-y-3">
        <div v-if="evidence.length">
          <h2 class="text-base">Experiments using this task</h2>
          <p class="mt-1 text-sm text-muted-foreground">
            Open a comparison to see this task’s paired results, or view the prompt and files as
            they were run.
          </p>
        </div>
        <ErrorState
          v-if="historyError"
          what="experiments"
          :error="historyError"
          @retry="retryHistory()"
        />
        <Skeleton v-else-if="historyPending" class="h-16 w-full" />
        <PaidEvidenceList
          v-else-if="evidence.length"
          :experiments="evidence"
          :task-id="taskId"
          :shown-snapshot-id="snapshotId"
        />
        <Empty v-else class="rounded-xl border border-dashed bg-card py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon"><FlaskConical /></EmptyMedia>
            <EmptyTitle>No experiment results for this task yet</EmptyTitle>
            <EmptyDescription>
              A comparison that uses this task will link back to its saved prompt, inputs, and
              paired results.
            </EmptyDescription>
          </EmptyHeader>
          <Button v-if="canPlan" variant="outline" as-child>
            <RouterLink :to="plan">Plan with this task <ArrowRight /></RouterLink>
          </Button>
        </Empty>
      </TabsContent>
    </Tabs>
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
