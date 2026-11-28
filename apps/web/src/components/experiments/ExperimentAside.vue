<script setup lang="ts">
import type { ExperimentDefinitionView, ExperimentReport } from '@agent-evals/contracts';
import { Skeleton } from '@/components/ui/skeleton';
import { dateTime, duration, usd } from '@/lib/format';
import ConfigDiff from './ConfigDiff.vue';

const props = defineProps<{
  report: ExperimentReport;
  definition: ExperimentDefinitionView | undefined;
}>();

function elapsed() {
  const { startedAt, finishedAt } = props.report.experiment;
  if (!startedAt || !finishedAt) return null;
  return duration(new Date(finishedAt).getTime() - new Date(startedAt).getTime());
}
</script>

<template>
  <aside class="divide-y rounded-lg border text-sm bg-card">
    <section class="space-y-2 p-5" aria-labelledby="hypothesis-heading">
      <h2 id="hypothesis-heading" class="text-sm">Hypothesis</h2>
      <p class="text-pretty text-muted-foreground">{{ report.hypothesis }}</p>
    </section>

    <section class="space-y-3 p-5" aria-labelledby="changed-heading">
      <h2 id="changed-heading" class="text-sm">What changed</h2>
      <ConfigDiff
        v-if="definition"
        :baseline="definition.configs.baseline.definition"
        :candidate="definition.configs.candidate.definition"
      />
      <Skeleton v-else class="h-10 w-full" />
    </section>

    <section class="p-5" aria-labelledby="facts-heading">
      <h2 id="facts-heading" class="sr-only">Experiment details</h2>
      <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt class="text-muted-foreground">Suite</dt>
        <dd class="truncate text-right">
          <RouterLink :to="`/suites/${report.experiment.suiteId}`" class="hover:underline">
            {{ definition?.suite.definition.name ?? report.experiment.suiteId }}
          </RouterLink>
        </dd>
        <dt class="text-muted-foreground">Runs</dt>
        <dd class="text-right tabular-nums">
          {{ report.tasks.length }} tasks × {{ report.experiment.trialsPerTask }} trials × 2 configs
        </dd>
        <dt class="text-muted-foreground">Spent</dt>
        <dd class="text-right tabular-nums">
          {{ usd(report.experiment.spentUsd) }} of {{ usd(report.experiment.budgetUsd) }}
        </dd>
        <template v-if="elapsed()">
          <dt class="text-muted-foreground">Took</dt>
          <dd class="text-right tabular-nums">{{ elapsed() }}</dd>
        </template>
        <dt class="text-muted-foreground">Created</dt>
        <dd class="text-right">{{ dateTime(report.experiment.createdAt) }}</dd>
        <dt class="text-muted-foreground">Hermes</dt>
        <dd v-if="report.hermes.version === 'unavailable'" class="text-right text-muted-foreground">
          Not recorded
        </dd>
        <dd v-else class="truncate text-right font-mono text-xs leading-5">
          {{ report.hermes.version
          }}<template v-if="report.hermes.commit !== report.hermes.version">
            · {{ report.hermes.commit.slice(0, 7) }}</template
          >
        </dd>
      </dl>
    </section>
  </aside>
</template>
