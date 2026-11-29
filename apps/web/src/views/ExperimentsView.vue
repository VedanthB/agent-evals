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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { isSetupExperiment, sortStudy, usePaidStudy } from '@/lib/paid-study';
import { useQueryParam } from '@/lib/route-state';

const { experiments, activeExperiments, paidHistory } = usePaidStudy();
const comparisons = computed(() =>
  sortStudy(paidHistory.value.filter((e) => !isSetupExperiment(e))),
);
const setup = computed(() => paidHistory.value.filter(isSetupExperiment));
const show = useQueryParam('show', 'comparisons', ['comparisons', 'preflight']);
const visible = computed(() => (show.value === 'preflight' ? setup.value : comparisons.value));
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Experiments' }]"
    title="Experiments"
    description="See what changed when two Hermes setups ran the same tasks. Open any comparison to inspect the runs behind the result."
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
    <template v-else>
      <section
        v-if="show === 'comparisons' && activeExperiments.length"
        aria-labelledby="active-heading"
        class="space-y-3"
      >
        <h2 id="active-heading" class="text-base">In progress</h2>
        <ExperimentsTable :experiments="activeExperiments" />
      </section>
      <section aria-labelledby="experiment-history" class="space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="max-w-[68ch] space-y-1">
            <h2 id="experiment-history" class="text-base">
              {{ show === 'preflight' ? 'Preflight runs' : 'Comparison history' }}
            </h2>
            <p class="text-sm text-muted-foreground">
              {{
                show === 'preflight'
                  ? 'These small paid runs checked provider connectivity, task difficulty, or grading before the main comparisons.'
                  : 'Each row shows two saved setups and what happened when they ran the same tasks.'
              }}
            </p>
          </div>
          <Select v-model="show">
            <SelectTrigger aria-label="Show experiment history" class="h-8 min-w-40"
              ><SelectValue
            /></SelectTrigger>
            <SelectContent>
              <SelectItem value="comparisons">Comparisons</SelectItem>
              <SelectItem value="preflight">Preflight runs</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <ExperimentsTable v-if="visible.length" :experiments="visible" />
        <Empty v-else class="rounded-xl border border-dashed bg-card py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon"><FlaskConical /></EmptyMedia>
            <EmptyTitle>{{
              show === 'preflight' ? 'No preflight runs in this workspace' : 'No comparisons yet'
            }}</EmptyTitle>
            <EmptyDescription v-if="show === 'comparisons'">
              Start with a suite and two agent setups. The planner shows your run count and cost
              before launch.
            </EmptyDescription>
          </EmptyHeader>
          <Button v-if="show === 'comparisons'" variant="outline" as-child>
            <RouterLink to="/suites">Choose a suite</RouterLink>
          </Button>
          <Button v-else variant="outline" @click="show = 'comparisons'"
            >Back to comparisons</Button
          >
        </Empty>
      </section>
    </template>
  </PageBody>
</template>
