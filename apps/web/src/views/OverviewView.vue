<script setup lang="ts">
import { computed } from 'vue';
import { ArrowRight, Bot, FileText, FlaskConical } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import ResultsForest from '@/components/overview/ResultsForest.vue';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { percent, points, usd } from '@/lib/format';
import { featuredTaskExample } from '@/lib/matched-trial';
import { registeredStudy, sortStudy, usePaidStudy } from '@/lib/paid-study';
import { useExperimentReport } from '@/lib/queries';
import { taskPath } from '@/lib/paths';

const { experiments, paidHistory } = usePaidStudy();
const studies = computed(() => sortStudy(paidHistory.value));
const memory = computed(() => studies.value.find((e) => registeredStudy(e.id)?.code === 'E2'));
const memoryReport = useExperimentReport(() => memory.value?.id ?? '');
const memoryArms = computed(() => memoryReport.data.value?.arms);
const memoryResult = computed(() => memory.value?.result);
const memoryRows = computed(() => {
  const arms = memoryArms.value;
  return arms
    ? [
        { label: 'Memory off', value: arms.baseline.passRate.mean, fill: 'bg-baseline' },
        { label: 'Memory on', value: arms.candidate.passRate.mean, fill: 'bg-candidate' },
      ]
    : [];
});
const matchedExample = computed(() => featuredTaskExample(memoryReport.data.value?.tasks ?? []));
const matchedTask = computed(() =>
  memory.value && matchedExample.value
    ? {
        path: taskPath(matchedExample.value.task.taskId),
        query: { experiment: memory.value.id },
      }
    : null,
);
const failingRun = computed(() => {
  const pair = matchedExample.value;
  return pair && [pair.baseline, pair.candidate].find((run) => run.outcome === 'failed');
});
const workflow = computed(() => [
  {
    icon: FileText,
    title: matchedTask.value ? 'Inspect the matched task' : 'Browse tasks',
    detail: 'Read the prompt, input files, and pass rules.',
    to: matchedTask.value ?? '/suites',
  },
  {
    icon: Bot,
    title: 'Browse agent setups',
    detail: 'See which model, tools, skills, and memory Hermes uses.',
    to: '/configs',
  },
  {
    icon: FlaskConical,
    title: memory.value ? 'Try the memory experiment plan' : 'Plan an experiment',
    detail: 'Choose the setups, tasks, trials, and budget.',
    to: memory.value
      ? { path: '/experiments/new', query: { from: memory.value.id } }
      : '/experiments/new',
  },
]);
const spend = computed(() => studies.value.reduce((sum, e) => sum + e.spentUsd, 0));
const runs = computed(() => studies.value.reduce((sum, e) => sum + e.progress.finished, 0));
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Overview' }]"
    title="Evaluate Hermes agents"
    description="Give two versions of a Hermes agent the same tasks. See which version passes more often, what it costs, and what happened in each run."
    large
  />

  <PageBody>
    <ErrorState
      v-if="experiments.isError.value"
      what="experiments"
      :error="experiments.error.value"
      @retry="experiments.refetch()"
    />
    <Skeleton v-else-if="experiments.isPending.value" class="h-72 w-full" />
    <template v-else>
      <section
        v-if="!studies.length"
        aria-labelledby="overview-empty"
        class="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5"
      >
        <div class="space-y-1">
          <h2 id="overview-empty" class="text-base">No results yet</h2>
          <p class="max-w-[65ch] text-sm text-muted-foreground">
            Browse tasks and plan an experiment. Results appear here when the experiment finishes.
          </p>
        </div>
        <Button as-child>
          <RouterLink to="/experiments/new"><FlaskConical /> Plan experiment</RouterLink>
        </Button>
      </section>
      <section
        v-if="memory"
        aria-labelledby="featured-result"
        class="grid min-w-0 overflow-hidden rounded-xl border bg-card lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
      >
        <div class="flex flex-col justify-between gap-5 p-5 sm:p-7">
          <div>
            <p class="mb-2 text-sm font-medium text-primary-strong">Recorded experiment</p>
            <h2 id="featured-result" class="text-xl text-pretty sm:text-2xl">
              {{ registeredStudy(memory.id)?.title ?? memory.name }}
            </h2>
            <p class="mt-2 max-w-[45ch] text-sm text-pretty text-muted-foreground">
              {{ registeredStudy(memory.id)?.change }}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button as-child>
              <RouterLink :to="`/experiments/${memory.id}`">
                Open memory report <ArrowRight aria-hidden="true" />
              </RouterLink>
            </Button>
            <RouterLink
              v-if="failingRun"
              :to="`/runs/${failingRun.runId}`"
              class="text-sm font-medium text-primary-strong underline-offset-4 hover:underline"
            >
              Inspect the failed trial
            </RouterLink>
          </div>
        </div>

        <div class="min-w-0 border-t bg-subtle/60 p-5 sm:p-7 lg:border-t-0 lg:border-l">
          <div class="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p class="text-sm font-medium">Pass rate by setup</p>
            <p v-if="memoryResult" class="text-sm text-muted-foreground tabular-nums">
              <strong class="font-semibold text-foreground">
                {{ points(memoryResult.meanDifference, 1) }}
              </strong>
              with memory · {{ memoryResult.n }} paired tasks
            </p>
          </div>
          <dl v-if="memoryRows.length" class="grid grid-cols-2 gap-3 sm:gap-4">
            <div
              v-for="row in memoryRows"
              :key="row.label"
              class="min-w-0 space-y-3 rounded-lg border bg-card p-3.5 sm:p-4"
            >
              <dt class="text-sm font-medium text-muted-foreground">{{ row.label }}</dt>
              <dd class="space-y-3">
                <span class="block text-2xl font-semibold tabular-nums sm:text-3xl">
                  {{ percent(row.value, 1) }}
                </span>
                <span class="block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <span
                    :class="['block h-full rounded-full', row.fill]"
                    :style="{ width: percent(row.value, 2) }"
                  />
                </span>
              </dd>
            </div>
          </dl>
          <Skeleton v-else-if="memoryReport.isPending.value" class="h-28 w-full" />
          <p v-else class="text-sm text-muted-foreground">Open the report for the full result.</p>
        </div>
      </section>

      <nav
        aria-label="Explore the evaluation workflow"
        class="@container rounded-xl border bg-card"
      >
        <ul class="grid divide-y @3xl:grid-cols-3 @3xl:divide-x @3xl:divide-y-0">
          <li v-for="step in workflow" :key="step.title" class="min-w-0">
            <RouterLink
              :to="step.to"
              class="group grid h-full grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 p-4 hover:bg-subtle focus-visible:outline-offset-[-2px] sm:p-5"
            >
              <span class="grid size-8 place-items-center rounded-md bg-subtle text-primary-strong">
                <component :is="step.icon" class="size-4" aria-hidden="true" />
              </span>
              <span>
                <span class="block text-sm font-semibold group-hover:text-primary-strong">
                  {{ step.title }}
                </span>
                <span class="mt-1 block text-sm text-pretty text-muted-foreground">
                  {{ step.detail }}
                </span>
              </span>
              <ArrowRight
                class="mt-0.5 size-4 text-muted-foreground group-hover:text-primary-strong"
                aria-hidden="true"
              />
            </RouterLink>
          </li>
        </ul>
      </nav>

      <ResultsForest v-if="studies.length" :experiments="studies" />

      <footer
        v-if="studies.length"
        class="flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-3 text-sm text-muted-foreground"
      >
        <span
          ><strong class="font-semibold text-foreground">{{ runs }}</strong> recorded runs</span
        >
        <span
          ><strong class="font-semibold text-foreground">{{ usd(spend) }}</strong> estimated model
          cost</span
        >
      </footer>
    </template>
  </PageBody>
</template>
