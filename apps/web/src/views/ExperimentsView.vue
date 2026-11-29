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
import { sortStudy, usePaidStudy } from '@/lib/paid-study';

const { experiments, activeExperiments, paidHistory } = usePaidStudy();
const history = computed(() => [...activeExperiments.value, ...sortStudy(paidHistory.value)]);
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Experiments' }]"
    title="Experiments"
    description="Run two Hermes setups on the same tasks. Open an experiment to see how the setups performed and inspect individual runs."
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
    <section v-else aria-labelledby="experiment-history" class="space-y-4">
      <h2 id="experiment-history" class="sr-only">Experiment history</h2>
      <ExperimentsTable v-if="history.length" :experiments="history" />
      <Empty v-else class="rounded-xl border border-dashed bg-card py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon"><FlaskConical /></EmptyMedia>
          <EmptyTitle>No experiments yet</EmptyTitle>
          <EmptyDescription>
            Start with a suite and two agent setups. The planner shows your run count and cost
            before launch.
          </EmptyDescription>
        </EmptyHeader>
        <Button variant="outline" as-child>
          <RouterLink to="/suites">Choose a suite</RouterLink>
        </Button>
      </Empty>
    </section>
  </PageBody>
</template>
