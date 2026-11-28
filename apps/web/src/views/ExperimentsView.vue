<script setup lang="ts">
import { FlaskConical, Plus } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import TableSkeleton from '@/components/common/TableSkeleton.vue';
import ExperimentsTable from '@/components/experiments/ExperimentsTable.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { useExperiments } from '@/lib/queries';

const experiments = useExperiments();
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Experiments' }]"
    title="Experiments"
    description="Each experiment runs one task suite under two agent configs and reports whether the candidate is better, and how sure you can be."
  >
    <template #actions>
      <Button as-child>
        <RouterLink to="/experiments/new"><Plus /> New experiment</RouterLink>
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
      v-else-if="experiments.data.value?.length === 0"
      class="rounded-lg border border-dashed py-16 bg-card"
    >
      <EmptyHeader>
        <EmptyMedia variant="icon"><FlaskConical /></EmptyMedia>
        <EmptyTitle>No experiments yet</EmptyTitle>
        <EmptyDescription class="max-w-md">
          Compare two configs on a task suite. Start with the two free mock agents to see how a
          report reads, then compare real models.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent class="flex-row justify-center">
        <Button as-child>
          <RouterLink
            to="/experiments/new?baseline=mock-sloppy&candidate=mock-careful&suite=agency-core"
          >
            Try the mock agents
          </RouterLink>
        </Button>
        <Button variant="outline" as-child>
          <RouterLink to="/suites">Browse suites</RouterLink>
        </Button>
      </EmptyContent>
    </Empty>
    <ExperimentsTable v-else-if="experiments.data.value" :experiments="experiments.data.value" />
  </PageBody>
</template>
