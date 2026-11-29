<script setup lang="ts">
import { suiteDisplayName } from '@/lib/display-names';
import type { ExperimentDefinitionView, ExperimentReport } from '@agent-evals/contracts';
import { dateTime, duration, usd } from '@/lib/format';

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
    <section class="p-5" aria-labelledby="facts-heading">
      <h2 id="facts-heading" class="mb-3 text-sm">Execution details</h2>
      <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt class="text-muted-foreground">Suite</dt>
        <dd class="truncate text-right">
          <RouterLink :to="`/suites/${report.experiment.suiteId}`" class="hover:underline">
            {{
              suiteDisplayName(
                report.experiment.suiteId,
                definition?.suite.definition.name ?? report.experiment.suiteId,
              )
            }}
          </RouterLink>
        </dd>
        <dt class="text-muted-foreground">Runs</dt>
        <dd class="text-right tabular-nums">
          {{ report.experiment.progress.finished }} /
          {{ report.experiment.progress.total }} finished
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
