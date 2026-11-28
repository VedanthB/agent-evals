<script setup lang="ts">
import { computed } from 'vue';
import { ArrowRight } from '@lucide/vue';
import type { ExperimentSummary, Verdict } from '@agent-evals/contracts';
import VerdictBadge from '@/components/common/VerdictBadge.vue';
import { Button } from '@/components/ui/button';
import { points } from '@/lib/format';
import { tryMockAgentsPath } from '@/lib/samples';
import { cn } from '@/lib/utils';

/**
 * Every experiment's result on one shared scale (a forest plot): the pass-rate difference
 * with its 95% interval. Rows to the right of zero favour the candidate.
 */
const props = defineProps<{
  experiments: ExperimentSummary[];
  configName: (id: string) => string;
}>();

const rows = computed(() => props.experiments.filter((e) => e.result).slice(0, 8));

const steps = [0.1, 0.2, 0.25, 0.4, 0.5, 0.6, 0.8, 1];
const domain = computed(() => {
  const extent = Math.max(
    0.08,
    ...rows.value.flatMap((e) => [
      Math.abs(e.result!.meanDifference),
      Math.abs(e.result!.ci?.low ?? 0),
      Math.abs(e.result!.ci?.high ?? 0),
    ]),
  );
  return steps.find((step) => step >= extent * 1.1) ?? 1;
});
const x = (value: number) =>
  `${((Math.max(-domain.value, Math.min(domain.value, value)) + domain.value) / (2 * domain.value)) * 100}%`;
const ticks = computed(() => [-domain.value, -domain.value / 2, 0, domain.value / 2, domain.value]);

const tone: Record<Verdict, string> = {
  better: 'bg-success',
  worse: 'bg-danger',
  equivalent: 'bg-muted-foreground',
  no_difference: 'bg-muted-foreground',
  insufficient_data: 'bg-warning',
};
</script>

<template>
  <section aria-labelledby="results-heading" class="rounded-lg border bg-card">
    <div class="flex items-start justify-between gap-4 border-b px-5 py-4">
      <div>
        <h2 id="results-heading" class="text-base">Results</h2>
        <p class="mt-1 text-sm text-muted-foreground">
          Pass-rate difference, candidate minus baseline, with its 95% interval.
        </p>
      </div>
      <Button variant="ghost" size="sm" as-child>
        <RouterLink to="/experiments">All experiments <ArrowRight /></RouterLink>
      </Button>
    </div>

    <div v-if="rows.length === 0" class="px-5 py-10 text-center">
      <p class="text-sm font-medium">No results yet</p>
      <p class="mt-1 text-sm text-muted-foreground">
        The free mock agents give a first result in under a minute.
      </p>
      <Button class="mt-4" as-child>
        <RouterLink :to="tryMockAgentsPath"> Run the mock experiment </RouterLink>
      </Button>
    </div>

    <div v-else class="px-5 py-3">
      <div class="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_10rem] items-end gap-4 pb-1">
        <span class="pl-1 text-[11px] text-muted-foreground">Points, candidate − baseline</span>
        <div class="relative h-5" aria-hidden="true">
          <span
            v-for="tick in ticks"
            :key="tick"
            class="absolute -translate-x-1/2 text-[11px] text-muted-foreground tabular-nums"
            :style="{ left: x(tick) }"
          >
            {{ tick === 0 ? '0' : points(tick, 0, false) }}
          </span>
        </div>
        <span />
      </div>
      <ul v-auto-animate class="divide-y">
        <li v-for="experiment in rows" :key="experiment.id">
          <RouterLink
            :to="`/experiments/${experiment.id}`"
            class="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_10rem] items-center gap-4 rounded-md py-3 hover:bg-subtle"
            :aria-label="`${experiment.name}: ${points(experiment.result!.meanDifference)}${experiment.result!.ci && experiment.result!.ci.low !== experiment.result!.ci.high ? `, 95% interval ${points(experiment.result!.ci.low)} to ${points(experiment.result!.ci.high)}` : ''}`"
          >
            <span class="min-w-0 pl-1">
              <span class="block truncate text-sm font-medium" :title="experiment.name">{{
                experiment.name
              }}</span>
              <span class="block truncate text-xs text-muted-foreground">
                {{ configName(experiment.baselineConfigId) }} →
                {{ configName(experiment.candidateConfigId) }}
              </span>
            </span>
            <!-- Stretched over the row's padding, so the zero line runs unbroken down the list. -->
            <span class="relative -my-3 self-stretch" aria-hidden="true">
              <span class="absolute inset-y-0 left-1/2 w-px bg-mark" />
              <span
                v-if="
                  experiment.result!.ci && experiment.result!.ci.low !== experiment.result!.ci.high
                "
                :class="
                  cn(
                    'absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full opacity-70',
                    tone[experiment.result!.verdict],
                  )
                "
                :style="{
                  left: x(experiment.result!.ci.low),
                  width: `calc(${x(experiment.result!.ci.high)} - ${x(experiment.result!.ci.low)})`,
                }"
              />
              <span
                :class="
                  cn(
                    'absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card',
                    tone[experiment.result!.verdict],
                  )
                "
                :style="{ left: x(experiment.result!.meanDifference) }"
              />
            </span>
            <span class="flex flex-col items-end gap-1 pr-1">
              <VerdictBadge
                :verdict="experiment.result!.verdict"
                short
                :interim="experiment.status === 'running' || experiment.status === 'queued'"
              />
              <span class="text-xs text-muted-foreground tabular-nums">
                {{ points(experiment.result!.meanDifference) }}
                <template
                  v-if="
                    experiment.result!.ci &&
                    experiment.result!.ci.low !== experiment.result!.ci.high
                  "
                >
                  ({{ points(experiment.result!.ci.low, 0, false) }} to
                  {{ points(experiment.result!.ci.high, 0, false) }})</template
                >
                · {{ experiment.result!.n }} {{ experiment.result!.n === 1 ? 'task' : 'tasks' }}
              </span>
            </span>
          </RouterLink>
        </li>
      </ul>
    </div>
  </section>
</template>
