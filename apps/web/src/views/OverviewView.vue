<script setup lang="ts">
import { computed, ref } from 'vue';
import { CircleHelp, Plus } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import HowItWorks from '@/components/overview/HowItWorks.vue';
import NextSteps from '@/components/overview/NextSteps.vue';
import RecentFailures from '@/components/overview/RecentFailures.vue';
import ResultsForest from '@/components/overview/ResultsForest.vue';
import RunningNow from '@/components/overview/RunningNow.vue';
import SummaryStats from '@/components/overview/SummaryStats.vue';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { isIntroHidden, setIntroHidden } from '@/lib/journey';
import {
  useConfigs,
  useExperiments,
  useHealth,
  useRecentRuns,
  useSuites,
  useTaskTitles,
} from '@/lib/queries';

const experiments = useExperiments();
const configs = useConfigs();
const suites = useSuites();
const health = useHealth();
const failures = useRecentRuns('failed', 6);
const titles = useTaskTitles();

const introHidden = ref(isIntroHidden());
function toggleIntro(hidden: boolean) {
  introHidden.value = hidden;
  setIntroHidden(hidden);
}

const configName = computed(() => {
  const names = new Map(configs.data.value?.map((config) => [config.id, config.name]));
  return (id: string) => names.get(id) ?? id;
});
const experimentName = computed(() => {
  const names = new Map(experiments.data.value?.map((e) => [e.id, e.name]));
  return (id: string) => names.get(id) ?? 'Experiment';
});
const latestExperiment = computed(
  () => experiments.data.value?.find((e) => e.status === 'completed')?.id,
);
const latestFailure = computed(() => failures.data.value?.[0]?.id);
const ready = computed(() => experiments.data.value && configs.data.value && suites.data.value);
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Overview' }]"
    title="Overview"
    description="Agent Evals tells you whether a change to your Hermes agent made it better or worse, how sure you can be, and why any run passed or failed."
  >
    <template #actions>
      <Button v-if="introHidden" variant="ghost" @click="toggleIntro(false)">
        <CircleHelp /> How it works
      </Button>
      <Button as-child>
        <RouterLink to="/experiments/new"><Plus /> New experiment</RouterLink>
      </Button>
    </template>
  </PageHeader>

  <PageBody>
    <ErrorState
      v-if="experiments.isError.value"
      what="the overview"
      :error="experiments.error.value"
      @retry="experiments.refetch()"
    />
    <template v-else-if="ready">
      <HowItWorks
        v-if="!introHidden"
        :latest-experiment="latestExperiment"
        :latest-failure="latestFailure"
        @hide="toggleIntro(true)"
      />
      <SummaryStats
        :experiments="experiments.data.value!"
        :configs="configs.data.value!"
        :suites="suites.data.value!"
      />
      <div class="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div class="min-w-0 space-y-6">
          <ResultsForest :experiments="experiments.data.value!" :config-name="configName" />
          <RecentFailures
            :runs="failures.data.value ?? []"
            :titles="titles"
            :experiment-name="experimentName"
          />
        </div>
        <div class="min-w-0 space-y-6">
          <RunningNow :experiments="experiments.data.value!" />
          <NextSteps
            :experiments="experiments.data.value!"
            :configs="configs.data.value!"
            :health="health.data.value"
            :latest-failure="latestFailure"
          />
        </div>
      </div>
    </template>
    <template v-else>
      <Skeleton class="h-44 w-full" />
      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Skeleton v-for="n in 4" :key="n" class="h-24 w-full" />
      </div>
      <Skeleton class="h-72 w-full" />
    </template>
  </PageBody>
</template>
