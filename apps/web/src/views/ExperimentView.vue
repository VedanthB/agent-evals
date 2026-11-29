<script setup lang="ts">
import { agentDisplayName } from '@/lib/display-names';
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { toast } from 'vue-sonner';
import { ArrowRight, Copy, Download, RotateCcw, Square } from '@lucide/vue';
import type { MatrixTask, MatrixTrial } from '@agent-evals/contracts';
import ArmLabel from '@/components/common/ArmLabel.vue';
import ConfirmAction from '@/components/common/ConfirmAction.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import StatusBadge from '@/components/common/StatusBadge.vue';
import TabNav from '@/components/common/TabNav.vue';
import TableSkeleton from '@/components/common/TableSkeleton.vue';
import CheckRatesTable from '@/components/experiments/CheckRatesTable.vue';
import ComparisonTable from '@/components/experiments/ComparisonTable.vue';
import ComparisonDesign from '@/components/experiments/ComparisonDesign.vue';
import ExperimentAside from '@/components/experiments/ExperimentAside.vue';
import ExperimentProgress from '@/components/experiments/ExperimentProgress.vue';
import ExperimentSetup from '@/components/experiments/ExperimentSetup.vue';
import RunsTable from '@/components/experiments/RunsTable.vue';
import TaskMatrix, {
  type TaskExample,
  type TaskFilter,
} from '@/components/experiments/TaskMatrix.vue';
import VerdictSummary from '@/components/experiments/VerdictSummary.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { ApiError } from '@/lib/api';
import { usd } from '@/lib/format';
import { registeredStudy } from '@/lib/paid-study';
import { useQueryParam } from '@/lib/route-state';
import {
  useExperimentAction,
  useExperimentDefinition,
  useExperimentReport,
  useExperimentRuns,
} from '@/lib/queries';

const props = defineProps<{ id: string }>();

const route = useRoute();
const report = useExperimentReport(() => props.id);
const definition = useExperimentDefinition(() => props.id);
const experiment = computed(() => report.data.value?.experiment);
const live = computed(
  () => experiment.value?.status === 'running' || experiment.value?.status === 'queued',
);
const runs = useExperimentRuns(() => props.id);
const study = computed(() => registeredStudy(props.id));
const minGain = computed(() => {
  const arms = report.data.value?.arms;
  if (!arms || arms.candidate.costUsd.mean === null || arms.baseline.costUsd.mean === null)
    return null;
  return (arms.candidate.costUsd.mean - arms.baseline.costUsd.mean) / 2;
});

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

function exampleFor(task: MatrixTask, trialNumber?: string): TaskExample | undefined {
  const judged = (trial: MatrixTrial) =>
    trial.status === 'finished' && (trial.outcome === 'passed' || trial.outcome === 'failed');
  const pairs = task.arms.baseline.trials.flatMap((baseline) => {
    const candidate = task.arms.candidate.trials.find((trial) => trial.trial === baseline.trial);
    return candidate ? [{ task, baseline, candidate }] : [];
  });
  const selected = pairs.find(({ baseline }) => String(baseline.trial) === trialNumber);
  if (selected) return selected;
  const finished = pairs.filter(({ baseline, candidate }) => judged(baseline) && judged(candidate));
  return (
    finished.find(({ baseline, candidate }) => baseline.outcome !== candidate.outcome) ??
    finished[0]
  );
}

const featuredExample = computed(() => {
  const tasks = report.data.value?.tasks ?? [];
  const ranked = [...tasks].sort(
    (a, b) => Math.abs(b.difference ?? 0) - Math.abs(a.difference ?? 0),
  );
  for (const task of ranked) {
    const pair = exampleFor(task);
    if (pair) return pair;
  }
  return undefined;
});
const selectedTask = computed(() =>
  report.data.value?.tasks.find((task) => task.taskId === route.query.focusTask),
);
const selectedExample = computed(() => {
  if (!selectedTask.value) return featuredExample.value;
  const trial = typeof route.query.focusTrial === 'string' ? route.query.focusTrial : undefined;
  return exampleFor(selectedTask.value, trial);
});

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
        <ArmLabel
          arm="baseline"
          :name="
            agentDisplayName(
              report.data.value.arms.baseline.configId,
              report.data.value.arms.baseline.configName,
            )
          "
        />
        <ArrowRight class="size-3.5 text-muted-foreground" aria-label="compared with" />
        <ArmLabel
          arm="candidate"
          :name="
            agentDisplayName(
              report.data.value.arms.candidate.configId,
              report.data.value.arms.candidate.configName,
            )
          "
        />
      </span>
      <span
        >{{ report.data.value.tasks.length }}
        {{ report.data.value.tasks.length === 1 ? 'task' : 'tasks' }} ×
        {{ experiment.trialsPerTask }}
        {{ experiment.trialsPerTask === 1 ? 'trial' : 'trials' }}</span
      >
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
        v-if="experiment?.status === 'completed' && errored > 0"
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
        <RouterLink :to="`/experiments/new?from=${id}`"><Copy /> Copy plan</RouterLink>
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
      <Skeleton class="h-9 w-80 max-w-full" />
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

      <Alert v-if="experiment.status === 'cancelled'" class="border-warning/40 bg-warning-soft">
        <AlertTitle>Cancelled run plan</AlertTitle>
        <AlertDescription>
          This exploratory report uses complete trial rounds. Tasks and Runs still show the evidence
          from each attempt.
        </AlertDescription>
      </Alert>

      <Tabs v-model="tab" class="gap-6">
        <TabNav
          id="experiment-tabs"
          :tabs="[
            { value: 'overview', label: 'Overview' },
            { value: 'tasks', label: 'Tasks', count: report.data.value.tasks.length },
            { value: 'runs', label: 'Runs', count: experiment.progress.total },
            { value: 'setup', label: 'Setup' },
          ]"
        />

        <TabsContent value="overview" class="space-y-6">
          <Alert v-if="live" class="bg-primary-soft/50">
            <AlertTitle>Results so far</AlertTitle>
            <AlertDescription>
              The verdict updates as runs finish. Wait for every run before acting on it: stopping
              when a number looks good makes false wins more likely.
            </AlertDescription>
          </Alert>
          <div class="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            <VerdictSummary :report="report.data.value">
              <template v-if="study?.code === 'E3' && minGain !== null" #observation>
                <h3 class="text-sm font-semibold">Observed cost favors Haiku</h3>
                <p class="mt-1 text-sm leading-relaxed text-muted-foreground">
                  At {{ usd(2) }} per additional pass, Sonnet needed more than
                  {{ (minGain * 100).toFixed(1) }} extra percentage points to cover its cost. Both
                  setups reached 100%. With every task at the ceiling, the preregistered
                  cost-effectiveness decision remains inconclusive.
                </p>
              </template>
              <template v-else-if="study?.code === 'E0'" #observation>
                <h3 class="text-sm font-semibold">Calibration at the ceiling</h3>
                <p class="mt-1 text-sm leading-relaxed text-muted-foreground">
                  Both sides passed every run. None of 2,000 random re-splits produced a false
                  alarm. This is a weak calibration check because the outcomes never varied.
                </p>
              </template>
              <template v-else-if="study?.code === 'E1'" #observation>
                <h3 class="text-sm font-semibold">Playbook usage</h3>
                <p class="mt-1 text-sm leading-relaxed text-muted-foreground">
                  Hermes recorded the candidate opening the playbook in
                  {{ report.data.value.arms.candidate.skillUptake.runsWithSkillView }} of
                  {{ report.data.value.arms.candidate.skillUptake.runs }} runs.
                </p>
              </template>
            </VerdictSummary>
            <div class="grid min-w-0 gap-4">
              <ComparisonDesign
                :report="report.data.value"
                :definition="definition.data.value"
                :example="featuredExample"
              />
              <ExperimentAside :report="report.data.value" :definition="definition.data.value" />
            </div>
          </div>
          <ComparisonTable :report="report.data.value" />
          <CheckRatesTable
            v-if="report.data.value.checks.length"
            :checks="report.data.value.checks"
          />
        </TabsContent>

        <TabsContent value="tasks">
          <TaskMatrix
            v-model:filter="filter"
            :report="report.data.value"
            :example="selectedExample"
            :selected-task-id="selectedTask?.taskId"
          />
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
          <ErrorState
            v-else-if="definition.isError.value"
            what="the frozen setup"
            :error="definition.error.value"
            @retry="definition.refetch()"
          />
          <TableSkeleton v-else :rows="6" :columns="3" />
        </TabsContent>
      </Tabs>
    </template>
  </PageBody>
</template>
