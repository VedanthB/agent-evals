<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import type { ExperimentSummary } from '@agent-evals/contracts';
import ArmLabel from '@/components/common/ArmLabel.vue';
import StatusBadge from '@/components/common/StatusBadge.vue';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { dateTime, timeAgo, usd } from '@/lib/format';
import { useConfigs, useSuites } from '@/lib/queries';
import ExperimentProgress from './ExperimentProgress.vue';
import ExperimentResult from './ExperimentResult.vue';

defineProps<{ experiments: ExperimentSummary[] }>();

const router = useRouter();
const configs = useConfigs();
const suites = useSuites();

const configName = computed(() => {
  const names = new Map(configs.data.value?.map((config) => [config.id, config.name]));
  return (id: string) => names.get(id) ?? id;
});
const suiteName = computed(() => {
  const names = new Map(suites.data.value?.map((suite) => [suite.id, suite.name]));
  return (id: string) => names.get(id) ?? id;
});

const live = (experiment: ExperimentSummary) =>
  experiment.status === 'running' || experiment.status === 'queued';

function open(event: MouseEvent, id: string) {
  // Let links, and modified clicks that open a new tab, behave natively.
  if ((event.target as HTMLElement).closest('a') || event.metaKey || event.ctrlKey) return;
  void router.push(`/experiments/${id}`);
}
</script>

<template>
  <div class="overflow-hidden rounded-lg border bg-card">
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead class="min-w-64">Experiment</TableHead>
          <TableHead>Configs</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Result</TableHead>
          <TableHead class="hidden text-right xl:table-cell">Spent</TableHead>
          <TableHead class="hidden text-right xl:table-cell">Created</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow
          v-for="experiment in experiments"
          :key="experiment.id"
          class="cursor-pointer"
          @click="open($event, experiment.id)"
        >
          <TableCell class="min-w-64 whitespace-normal xl:max-w-0">
            <RouterLink :to="`/experiments/${experiment.id}`" class="font-medium hover:underline">
              {{ experiment.name }}
            </RouterLink>
            <p class="mt-0.5 truncate text-xs text-muted-foreground" :title="experiment.hypothesis">
              {{ suiteName(experiment.suiteId)
              }}<span class="xl:hidden">
                · {{ timeAgo(experiment.createdAt) }} · {{ usd(experiment.spentUsd) }} spent</span
              ><span class="hidden xl:inline"> · {{ experiment.hypothesis }}</span>
            </p>
          </TableCell>
          <TableCell class="max-w-64 whitespace-normal">
            <div class="flex flex-col gap-1 text-[13px]">
              <ArmLabel arm="baseline" :name="configName(experiment.baselineConfigId)" name-only />
              <ArmLabel
                arm="candidate"
                :name="configName(experiment.candidateConfigId)"
                name-only
              />
            </div>
          </TableCell>
          <TableCell>
            <div class="flex flex-col items-start gap-1.5">
              <StatusBadge :status="experiment.status" />
              <ExperimentProgress v-if="live(experiment)" :experiment="experiment" compact />
            </div>
          </TableCell>
          <TableCell><ExperimentResult :experiment="experiment" /></TableCell>
          <TableCell class="hidden text-right tabular-nums xl:table-cell">
            {{ usd(experiment.spentUsd) }}
            <span class="block text-xs text-muted-foreground"
              >of {{ usd(experiment.budgetUsd) }}</span
            >
          </TableCell>
          <TableCell
            class="hidden text-right text-muted-foreground xl:table-cell"
            :title="dateTime(experiment.createdAt)"
          >
            {{ timeAgo(experiment.createdAt) }}
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  </div>
</template>
