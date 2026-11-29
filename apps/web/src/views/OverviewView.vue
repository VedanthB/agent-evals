<script setup lang="ts">
import { computed } from 'vue';
import { ArrowRight, FlaskConical } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import ResultsForest from '@/components/overview/ResultsForest.vue';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { percent, points, usd } from '@/lib/format';
import { isSetupExperiment, registeredStudy, sortStudy, usePaidStudy } from '@/lib/paid-study';
import { useExperimentReport } from '@/lib/queries';
import { taskPath } from '@/lib/paths';

const { experiments, paidExperiments } = usePaidStudy();
const studies = computed(() =>
  sortStudy(paidExperiments.value.filter((experiment) => !isSetupExperiment(experiment))),
);
const memory = computed(() => studies.value.find((e) => registeredStudy(e.id)?.code === 'E2'));
const model = computed(() => studies.value.find((e) => registeredStudy(e.id)?.code === 'E3'));
const memoryReport = useExperimentReport(() => memory.value?.id ?? '');
const modelReport = useExperimentReport(() => model.value?.id ?? '');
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
const failingRun = computed(() =>
  memoryReport.data.value?.tasks
    .flatMap((task) => task.arms.candidate.trials)
    .find((run) => run.outcome === 'failed'),
);
const modelArms = computed(() => modelReport.data.value?.arms);
const costRatio = computed(() => {
  const baseline = modelArms.value?.baseline.costUsd.mean;
  const candidate = modelArms.value?.candidate.costUsd.mean;
  return baseline && candidate ? (candidate / baseline).toFixed(1) : null;
});
const spend = computed(() => paidExperiments.value.reduce((sum, e) => sum + e.spentUsd, 0));
const runs = computed(() => studies.value.reduce((sum, e) => sum + e.progress.finished, 0));
const setupCount = computed(() => paidExperiments.value.filter(isSetupExperiment).length);
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Overview' }]"
    title="Evaluate Hermes agents"
    description="Give two versions of a Hermes agent the same tasks. See which version passes more often, what it costs, and what happened in each run."
    large
  >
    <template #actions>
      <Button as-child>
        <RouterLink to="/experiments/new"><FlaskConical /> Plan experiment</RouterLink>
      </Button>
    </template>
  </PageHeader>

  <PageBody>
    <ErrorState
      v-if="experiments.isError.value"
      what="the paid experiments"
      :error="experiments.error.value"
      @retry="experiments.refetch()"
    />
    <Skeleton v-else-if="experiments.isPending.value" class="h-72 w-full" />
    <template v-else>
      <section
        v-if="!paidExperiments.length"
        aria-labelledby="overview-empty"
        class="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5"
      >
        <div class="space-y-1">
          <h2 id="overview-empty" class="text-base">No paid results yet</h2>
          <p class="max-w-[65ch] text-sm text-muted-foreground">
            You can browse tasks and plan a comparison now. Completed paid comparisons will appear
            here.
          </p>
        </div>
        <Button variant="outline" as-child>
          <RouterLink to="/suites">Browse task catalog <ArrowRight /></RouterLink>
        </Button>
      </section>
      <div
        class="grid min-w-0 items-stretch gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(15rem,0.38fr)] lg:gap-x-6"
      >
        <section
          v-if="memory"
          aria-labelledby="featured-result"
          class="min-w-0 rounded-xl border bg-card p-5 sm:p-7"
        >
          <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div>
              <h2 id="featured-result" class="text-xl sm:text-2xl">Does client memory help?</h2>
              <p class="mt-2 max-w-[62ch] text-pretty text-muted-foreground">
                In E2, both setups used Haiku. We enabled client memory for one and gave both the
                same tasks and pass checks.
              </p>
            </div>
            <span class="rounded-md border bg-subtle px-2 py-1 text-xs text-muted-foreground">
              Paid comparison
            </span>
          </div>

          <div
            v-if="memoryRows.length"
            class="my-5 border-y py-4 sm:my-6"
            aria-label="Pass rate by setup"
          >
            <div
              class="mb-3 flex items-center justify-between gap-4 text-xs font-medium text-muted-foreground"
            >
              <span>Pass rate</span>
              <span v-if="memoryResult"
                >{{ points(memoryResult.meanDifference, 1) }} with memory</span
              >
            </div>
            <dl class="space-y-3">
              <div
                v-for="row in memoryRows"
                :key="row.label"
                class="grid grid-cols-[5.5rem_minmax(0,1fr)_3.25rem] items-center gap-3"
              >
                <dt class="font-medium">{{ row.label }}</dt>
                <dd class="contents">
                  <span class="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <span
                      :class="['block h-full rounded-full', row.fill]"
                      :style="{ width: percent(row.value, 2) }"
                    />
                  </span>
                  <span class="text-right font-semibold tabular-nums">{{
                    percent(row.value, 1)
                  }}</span>
                </dd>
              </div>
            </dl>
          </div>
          <Skeleton v-else-if="memoryReport.isPending.value" class="my-5 h-24 w-full" />

          <div
            class="flex flex-wrap items-center gap-x-4 gap-y-2"
            :class="!memoryRows.length && 'mt-4'"
          >
            <Button variant="outline" as-child>
              <RouterLink :to="`/experiments/${memory.id}`"
                >Open memory report <ArrowRight
              /></RouterLink>
            </Button>
            <RouterLink
              v-if="failingRun"
              :to="`/runs/${failingRun.runId}`"
              class="font-medium text-primary-strong hover:underline"
            >
              Inspect a failed run
            </RouterLink>
          </div>
        </section>

        <section
          aria-labelledby="workspace-guide"
          class="min-w-0 rounded-xl border bg-subtle px-5 py-5 sm:px-6"
          :class="!memory && 'lg:col-span-2'"
        >
          <h2 id="workspace-guide" class="text-base">From a task to an experiment</h2>
          <ul class="mt-2 divide-y">
            <li class="py-3.5">
              <RouterLink
                :to="model ? taskPath('agency-core/normalise-phones') : '/suites'"
                class="group flex items-center justify-between gap-3 font-semibold hover:text-primary-strong"
              >
                {{ model ? 'Inspect a CSV task' : 'Browse tasks' }}
                <ArrowRight
                  class="size-4 shrink-0 text-muted-foreground group-hover:text-primary-strong"
                />
              </RouterLink>
              <p class="mt-1 text-muted-foreground">
                A task gives Hermes instructions and defines what counts as a pass.
              </p>
            </li>
            <li class="py-3.5">
              <RouterLink
                to="/configs"
                class="group flex items-center justify-between gap-3 font-semibold hover:text-primary-strong"
              >
                Browse agent setups
                <ArrowRight
                  class="size-4 shrink-0 text-muted-foreground group-hover:text-primary-strong"
                />
              </RouterLink>
              <p class="mt-1 text-muted-foreground">
                A setup selects the model, tools, skills and memory Hermes starts with.
              </p>
            </li>
            <li class="pt-3.5">
              <RouterLink
                :to="
                  memory
                    ? { path: '/experiments/new', query: { from: memory.id } }
                    : '/experiments/new'
                "
                class="group flex items-center justify-between gap-3 font-semibold hover:text-primary-strong"
              >
                {{ memory ? 'Try the memory experiment plan' : 'Plan an experiment' }}
                <ArrowRight
                  class="size-4 shrink-0 text-muted-foreground group-hover:text-primary-strong"
                />
              </RouterLink>
              <p class="mt-1 text-muted-foreground">
                An experiment runs both setups on the same tasks and compares the outcomes.
              </p>
            </li>
          </ul>
        </section>
      </div>

      <ResultsForest v-if="studies.length" :experiments="studies" />

      <section
        v-if="model && modelArms && costRatio"
        aria-labelledby="model-decision"
        class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-lg border bg-card p-4 sm:px-5"
      >
        <div class="min-w-0">
          <h2 id="model-decision" class="text-base">E3 · Cost of switching models</h2>
          <p class="mt-1 text-pretty text-muted-foreground">
            Haiku passed {{ percent(modelArms.baseline.passRate.mean) }} at
            {{ usd(modelArms.baseline.costUsd.mean) }} per run. Sonnet passed
            {{ percent(modelArms.candidate.passRate.mean) }} at
            {{ usd(modelArms.candidate.costUsd.mean) }} per run, {{ costRatio }}× the cost.
          </p>
        </div>
        <Button variant="ghost" size="sm" as-child>
          <RouterLink :to="`/experiments/${model.id}`">Open model report <ArrowRight /></RouterLink>
        </Button>
      </section>

      <footer
        v-if="paidExperiments.length"
        class="flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-3 text-sm text-muted-foreground"
      >
        <span
          ><strong class="font-semibold text-foreground">{{ runs }}</strong> comparison runs</span
        >
        <span
          ><strong class="font-semibold text-foreground">{{ usd(spend) }}</strong> recorded model
          spend</span
        >
        <RouterLink
          v-if="setupCount"
          to="/experiments?show=preflight"
          class="font-medium text-primary-strong hover:underline"
          >View {{ setupCount }} preflight runs</RouterLink
        >
      </footer>
    </template>
  </PageBody>
</template>
