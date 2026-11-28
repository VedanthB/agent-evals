<script setup lang="ts">
import { computed } from 'vue';
import { toast } from 'vue-sonner';
import { ArrowRight, Copy, Download, RotateCcw, Square } from '@lucide/vue';
import ArmLabel from '@/components/common/ArmLabel.vue';
import ConfirmAction from '@/components/common/ConfirmAction.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import StatusBadge from '@/components/common/StatusBadge.vue';
import TableSkeleton from '@/components/common/TableSkeleton.vue';
import CheckRatesTable from '@/components/experiments/CheckRatesTable.vue';
import ComparisonTable from '@/components/experiments/ComparisonTable.vue';
import ExperimentAside from '@/components/experiments/ExperimentAside.vue';
import ExperimentProgress from '@/components/experiments/ExperimentProgress.vue';
import ExperimentSetup from '@/components/experiments/ExperimentSetup.vue';
import RunsTable from '@/components/experiments/RunsTable.vue';
import TaskMatrix, { type TaskFilter } from '@/components/experiments/TaskMatrix.vue';
import VerdictSummary from '@/components/experiments/VerdictSummary.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApiError } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { useQueryParam } from '@/lib/route-state';
import {
  useExperimentAction,
  useExperimentDefinition,
  useExperimentReport,
  useExperimentRuns,
} from '@/lib/queries';

const props = defineProps<{ id: string }>();

const report = useExperimentReport(() => props.id);
const definition = useExperimentDefinition(() => props.id);
const experiment = computed(() => report.data.value?.experiment);
const live = computed(
  () => experiment.value?.status === 'running' || experiment.value?.status === 'queued',
);
const runs = useExperimentRuns(() => props.id, live);

const tabs = ['overview', 'tasks', 'runs', 'setup'] as const;
type Tab = (typeof tabs)[number];

/** Tab and task filter live in the URL, so a view can be linked and survives a reload. */
const tab = useQueryParam<Tab>('tab', 'overview', tabs);
const filter = useQueryParam<TaskFilter>('filter', 'all', [
  'all',
  'improved',
  'regressed',
  'unchanged',
  'incomplete',
]);

const titles = computed(
  () => new Map(report.data.value?.tasks.map((task) => [task.taskId, task.title])),
);
const errored = computed(() => experiment.value?.progress.errored ?? 0);

const cancel = useExperimentAction('cancel');
const retry = useExperimentAction('retry-errored');

function failure(error: unknown) {
  toast.error(error instanceof ApiError ? error.message : 'The request failed.');
}

function onCancel() {
  cancel.mutate(props.id, {
    onSuccess: () =>
      toast.success(
        'Cancelling. Runs in progress stop within a few seconds; finished runs are kept.',
      ),
    onError: failure,
  });
}

function onRetry() {
  retry.mutate(props.id, {
    onSuccess: () =>
      toast.success(`Retrying ${errored.value} errored ${errored.value === 1 ? 'run' : 'runs'}.`),
    onError: failure,
  });
}
</script>

<template>
  <PageHeader
    :crumbs="[
      { label: 'Experiments', to: '/experiments' },
      { label: experiment?.name ?? 'Experiment' },
    ]"
    :title="experiment?.name"
    :loading="report.isPending.value"
  >
    <template v-if="experiment && report.data.value" #meta>
      <StatusBadge :status="experiment.status" />
      <span class="inline-flex min-w-0 items-center gap-2 text-foreground">
        <ArmLabel arm="baseline" :name="report.data.value.arms.baseline.configName" name-only />
        <ArrowRight class="size-3.5 text-muted-foreground" aria-label="compared with" />
        <ArmLabel arm="candidate" :name="report.data.value.arms.candidate.configName" name-only />
      </span>
      <span
        >{{ report.data.value.tasks.length }} tasks × {{ experiment.trialsPerTask }} trials</span
      >
      <span :title="experiment.createdAt">Created {{ timeAgo(experiment.createdAt) }}</span>
    </template>
    <template v-if="experiment" #actions>
      <ConfirmAction
        v-if="live"
        title="Cancel this experiment?"
        confirm-label="Cancel experiment"
        cancel-label="Keep running"
        destructive
        @confirm="onCancel"
      >
        <template #trigger>
          <Button variant="outline" :disabled="cancel.isPending.value"><Square /> Cancel</Button>
        </template>
        Runs in progress stop and queued runs are dropped. Finished runs and their results are kept,
        and the report shows what was measured.
      </ConfirmAction>
      <ConfirmAction
        v-if="!live && errored > 0"
        :title="`Retry ${errored} errored ${errored === 1 ? 'run' : 'runs'}?`"
        confirm-label="Retry runs"
        @confirm="onRetry"
      >
        <template #trigger>
          <Button variant="outline" :disabled="retry.isPending.value"
            ><RotateCcw /> Retry errored</Button
          >
        </template>
        Errored runs hit a provider or platform problem and were left out of the statistics.
        Retrying runs them again with the same snapshot, within the remaining budget.
      </ConfirmAction>
      <Button variant="outline" as-child>
        <a :href="`/api/experiments/${id}/export`" download><Download /> Export</a>
      </Button>
      <Button variant="outline" as-child>
        <RouterLink :to="`/experiments/new?from=${id}`"><Copy /> Duplicate</RouterLink>
      </Button>
    </template>
  </PageHeader>

  <PageBody>
    <ErrorState
      v-if="report.isError.value"
      what="this experiment"
      :error="report.error.value"
      @retry="report.refetch()"
    >
      <Button variant="outline" size="sm" as-child
        ><RouterLink to="/experiments">All experiments</RouterLink></Button
      >
    </ErrorState>

    <template v-else-if="report.isPending.value">
      <Skeleton class="h-9 w-80" />
      <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Skeleton class="h-72 w-full" />
        <Skeleton class="h-72 w-full" />
      </div>
      <TableSkeleton :rows="6" :columns="4" />
    </template>

    <template v-else-if="report.data.value && experiment">
      <div v-if="live" class="rounded-lg border p-4 bg-card">
        <ExperimentProgress :experiment="experiment" />
      </div>
      <Alert
        v-if="experiment.status === 'stopped_budget'"
        class="border-warning/40 bg-warning-soft"
      >
        <AlertTitle>Stopped at the budget</AlertTitle>
        <AlertDescription>
          The next runs would have exceeded the {{ experiment.budgetUsd }} USD budget, so the
          experiment stopped early. The report covers the runs that finished.
        </AlertDescription>
      </Alert>

      <Tabs v-model="tab" class="gap-6">
        <TabsList variant="line" class="w-full justify-start border-b pb-[5px]">
          <TabsTrigger value="overview" class="flex-none px-3">Overview</TabsTrigger>
          <TabsTrigger value="tasks" class="flex-none px-3">
            Tasks
            <span class="text-muted-foreground tabular-nums">{{
              report.data.value.tasks.length
            }}</span>
          </TabsTrigger>
          <TabsTrigger value="runs" class="flex-none px-3">
            Runs
            <span class="text-muted-foreground tabular-nums">{{ experiment.progress.total }}</span>
          </TabsTrigger>
          <TabsTrigger value="setup" class="flex-none px-3">Setup</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" class="space-y-8">
          <Alert v-if="live" class="bg-primary/[0.04]">
            <AlertTitle>Results so far</AlertTitle>
            <AlertDescription>
              The verdict updates as runs finish. Wait for every run before acting on it: stopping
              when a number looks good makes false wins more likely.
            </AlertDescription>
          </Alert>
          <div class="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
            <VerdictSummary :report="report.data.value" />
            <ExperimentAside :report="report.data.value" :definition="definition.data.value" />
          </div>
          <ComparisonTable :report="report.data.value" />
          <CheckRatesTable
            v-if="report.data.value.checks.length"
            :checks="report.data.value.checks"
          />
        </TabsContent>

        <TabsContent value="tasks">
          <TaskMatrix v-model:filter="filter" :report="report.data.value" />
        </TabsContent>

        <TabsContent value="runs">
          <TableSkeleton v-if="runs.isPending.value" :rows="8" :columns="8" />
          <ErrorState
            v-else-if="runs.isError.value"
            what="runs"
            :error="runs.error.value"
            @retry="runs.refetch()"
          />
          <RunsTable v-else-if="runs.data.value" :runs="runs.data.value" :titles="titles" />
        </TabsContent>

        <TabsContent value="setup">
          <ExperimentSetup
            v-if="definition.data.value"
            :report="report.data.value"
            :definition="definition.data.value"
          />
          <TableSkeleton v-else :rows="6" :columns="3" />
        </TabsContent>
      </Tabs>
    </template>
  </PageBody>
</template>
