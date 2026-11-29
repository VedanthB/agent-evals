<script setup lang="ts">
import { computed } from 'vue';
import { FlaskConical, Plus } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import TableSkeleton from '@/components/common/TableSkeleton.vue';
import ExperimentsTable from '@/components/experiments/ExperimentsTable.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { isSetupExperiment, sortStudy, usePaidStudy } from '@/lib/paid-study';

const { experiments, activeExperiments, paidHistory } = usePaidStudy();
const comparisons = computed(() =>
  sortStudy(paidHistory.value.filter((e) => !isSetupExperiment(e))),
);
const setup = computed(() => paidHistory.value.filter(isSetupExperiment));
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Experiments' }]"
    title="Experiments"
    description="Compare two agent setups on the same tasks. Open a report to see what changed, how each task was scored and which individual runs explain the result."
  >
    <template #actions>
      <Button as-child>
        <RouterLink to="/experiments/new"><Plus /> Plan experiment</RouterLink>
      </Button>
    </template>
  </PageHeader>

  <PageBody>
    <TableSkeleton v-if="experiments.isPending.value" :columns="6" />
    <ErrorState
      v-else-if="experiments.isError.value"
      what="experiments"
      :error="experiments.error.value"
      @retry="experiments.refetch()"
    />
    <Empty
      v-else-if="!paidHistory.length && !activeExperiments.length"
      class="rounded-lg border border-dashed bg-card py-16"
    >
      <EmptyHeader>
        <EmptyMedia variant="icon"><FlaskConical /></EmptyMedia>
        <EmptyTitle>No paid experiments yet</EmptyTitle>
        <EmptyDescription
          >Start with a suite and two agent setups. You can review the run count and cost before
          launching.</EmptyDescription
        >
      </EmptyHeader>
      <Button variant="outline" as-child
        ><RouterLink to="/suites">Choose a suite</RouterLink></Button
      >
    </Empty>
    <template v-else>
      <section v-if="activeExperiments.length" aria-labelledby="active-heading" class="space-y-3">
        <h2 id="active-heading" class="text-base">In progress</h2>
        <ExperimentsTable :experiments="activeExperiments" />
      </section>
      <section v-if="comparisons.length" aria-labelledby="comparisons-heading" class="space-y-3">
        <h2 id="comparisons-heading" class="text-base">Paid comparisons</h2>
        <ExperimentsTable :experiments="comparisons" />
      </section>
      <section
        v-if="setup.length"
        id="paid-setup"
        aria-labelledby="setup-heading"
        class="space-y-3 scroll-mt-20"
      >
        <div>
          <h2 id="setup-heading" class="text-base">Paid setup checks</h2>
          <p class="mt-1 text-sm text-muted-foreground">
            The API smoke test verified that real runs worked. The pilot checked the task suite and
            grading before the registered comparisons.
          </p>
        </div>
        <ExperimentsTable :experiments="setup" />
      </section>
    </template>
  </PageBody>
</template>
