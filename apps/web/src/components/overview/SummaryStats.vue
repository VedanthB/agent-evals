<script setup lang="ts">
import { computed } from 'vue';
import { Activity, FlaskConical, Library, Wallet } from '@lucide/vue';
import { motion } from 'motion-v';
import type { ConfigRow, ExperimentSummary, SuiteRow } from '@agent-evals/contracts';
import { count, usd } from '@/lib/format';
import { stagger } from '@/lib/motion';

/** Four numbers that say how much has been learned and what it cost. */
const props = defineProps<{
  experiments: ExperimentSummary[];
  configs: ConfigRow[];
  suites: SuiteRow[];
}>();

const stats = computed(() => {
  const all = props.experiments;
  const live = all.filter((e) => e.status === 'running' || e.status === 'queued').length;
  const completed = all.filter((e) => e.status === 'completed').length;
  const sum = (key: 'passed' | 'failed' | 'errored') =>
    all.reduce((total, e) => total + e.progress[key], 0);
  const judged = sum('passed') + sum('failed');
  const spent = all.reduce((total, e) => total + e.spentUsd, 0);
  const tasks = props.suites.reduce((total, suite) => total + suite.taskCount, 0);
  return [
    {
      label: 'Experiments',
      icon: FlaskConical,
      value: count(all.length),
      detail: `${completed} completed${live ? ` · ${live} running` : ''}`,
      to: '/experiments',
    },
    {
      label: 'Runs judged',
      icon: Activity,
      value: count(judged),
      detail: `${count(sum('passed'))} passed · ${count(sum('failed'))} failed · ${count(sum('errored'))} errored`,
      to: '/experiments',
    },
    {
      label: 'Model spend',
      icon: Wallet,
      value: usd(spent),
      detail:
        spent === 0
          ? 'So far only the free mock model has run'
          : `Across ${all.length} experiments`,
      to: '/experiments',
    },
    {
      label: 'Task library',
      icon: Library,
      value: `${count(tasks)} tasks`,
      detail: `${props.suites.length} suites · ${props.configs.length} configs`,
      to: '/suites',
    },
  ];
});
</script>

<template>
  <section aria-label="Summary" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    <motion.div
      v-for="(stat, index) in stats"
      :key="stat.label"
      :initial="{ opacity: 0, y: 8 }"
      :animate="{ opacity: 1, y: 0 }"
      :transition="stagger(index, 0.06)"
    >
      <RouterLink
        :to="stat.to"
        class="group block h-full rounded-lg border bg-card p-4 transition-colors hover:border-zinc-300"
      >
        <span class="flex items-center justify-between text-sm text-muted-foreground">
          {{ stat.label }}
          <component
            :is="stat.icon"
            class="size-4 text-muted-foreground/70 transition-colors group-hover:text-foreground"
            aria-hidden="true"
          />
        </span>
        <span class="mt-2 block text-2xl font-semibold tracking-tight tabular-nums">{{
          stat.value
        }}</span>
        <span class="mt-1 block truncate text-xs text-muted-foreground">{{ stat.detail }}</span>
      </RouterLink>
    </motion.div>
  </section>
</template>
