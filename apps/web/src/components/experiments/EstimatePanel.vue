<script setup lang="ts">
import { computed } from 'vue';
import { CircleAlert, TriangleAlert } from '@lucide/vue';
import type { ExperimentEstimate } from '@agent-evals/contracts';
import InfoTip from '@/components/common/InfoTip.vue';
import { Skeleton } from '@/components/ui/skeleton';
import { count, usd } from '@/lib/format';

const props = defineProps<{
  estimate: ExperimentEstimate | undefined;
  loading: boolean;
  budgetUsd: number;
  /** Shown instead of numbers when the form isn't complete enough to estimate. */
  incomplete?: string;
  error?: string;
}>();

const free = computed(() => props.estimate?.arms.every((arm) => arm.runCostUsd === 0) ?? false);
const trialsPerTask = computed(() => {
  const estimate = props.estimate;
  return estimate?.tasks ? estimate.runs / (estimate.tasks * 2) : 0;
});
const minutes = computed(() => {
  const m = props.estimate?.durationMinutes ?? 0;
  if (m <= 1) return 'under a minute';
  return m < 60 ? `about ${m} min` : `about ${Math.floor(m / 60)} h ${m % 60} min`;
});
</script>

<template>
  <section aria-labelledby="estimate-heading" :aria-busy="loading || undefined" class="space-y-4">
    <h2 id="estimate-heading" class="text-base">Run estimate</h2>

    <p v-if="incomplete" class="text-sm text-muted-foreground">{{ incomplete }}</p>
    <p v-else-if="error" class="text-sm text-danger-foreground">{{ error }}</p>
    <div v-else-if="loading && !estimate" class="space-y-2">
      <Skeleton class="h-5 w-full" />
      <Skeleton class="h-5 w-3/4" />
      <Skeleton class="h-5 w-2/3" />
    </div>

    <template v-else-if="estimate">
      <dl
        class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2.5 text-sm"
        :class="loading && 'opacity-60'"
      >
        <dt class="text-muted-foreground">Runs</dt>
        <dd class="text-right font-medium tabular-nums">{{ count(estimate.runs) }}</dd>
        <dd class="col-span-2 -mt-1.5 text-xs text-muted-foreground tabular-nums">
          {{ estimate.tasks }} {{ estimate.tasks === 1 ? 'task' : 'tasks' }} × {{ trialsPerTask }}
          {{ trialsPerTask === 1 ? 'trial' : 'trials' }} × 2 setups
        </dd>

        <dt class="flex items-center gap-1 text-muted-foreground">
          Cost
          <InfoTip
            label="About the cost estimate"
            text="We multiply the model’s list price by a typical run’s tokens (120K in, 3K out), before any cache savings. Active runs may cost more than forecast."
          />
        </dt>
        <dd class="text-right font-medium tabular-nums">
          {{
            free ? 'Free' : estimate.totalCostUsd === null ? 'Unknown' : usd(estimate.totalCostUsd)
          }}
        </dd>
        <dd
          v-if="!free"
          class="col-span-2 -mt-1.5 space-y-0.5 text-xs text-muted-foreground tabular-nums"
        >
          <span v-for="arm in estimate.arms" :key="arm.arm" class="flex justify-between gap-3">
            <span class="truncate capitalize"
              >{{ arm.arm }} · <span class="font-mono">{{ arm.modelId }}</span></span
            >
            <span>{{ usd(arm.runCostUsd) }} / run</span>
          </span>
        </dd>

        <dt class="text-muted-foreground">Budget cap</dt>
        <dd class="text-right tabular-nums">{{ usd(budgetUsd) }}</dd>

        <dt class="flex items-center gap-1 text-muted-foreground">
          Time
          <InfoTip
            label="About the time estimate"
            text="Assumes about a minute per run, several at once. The first experiment's real times replace this guess."
          />
        </dt>
        <dd class="text-right tabular-nums">{{ minutes }}</dd>

        <dt class="flex items-center gap-1 text-muted-foreground">
          Detectable difference
          <InfoTip
            label="About the detectable difference"
            text="A planning figure: with this many tasks, a true pass-rate difference smaller than this is usually missed (80% power, assuming a typical task-to-task spread). The report recomputes it from the spread the runs actually show. Add tasks to detect smaller effects; trials help less."
          />
        </dt>
        <dd class="text-right tabular-nums">
          {{ estimate.detectablePoints === null ? '—' : `±${estimate.detectablePoints} pts` }}
        </dd>
      </dl>

      <p
        v-if="estimate.blocker"
        class="flex gap-2 rounded-md bg-danger-soft p-3 text-sm text-danger-foreground"
        role="alert"
      >
        <CircleAlert class="mt-0.5 size-4 shrink-0" />
        <span class="text-pretty">{{ estimate.blocker }}</span>
      </p>
      <p
        v-if="estimate.detectablePoints !== null && estimate.detectablePoints > 20"
        class="flex gap-2 rounded-md bg-warning-soft p-3 text-sm text-warning-foreground"
      >
        <TriangleAlert class="mt-0.5 size-4 shrink-0" />
        <span class="text-pretty">
          With {{ estimate.tasks }} tasks, only differences of about
          {{ estimate.detectablePoints }} points or more are reliably detected. Add tasks if you
          expect a smaller effect; more trials help far less.
        </span>
      </p>
      <ul v-if="estimate.warnings.length" class="space-y-2">
        <li
          v-for="warning in estimate.warnings"
          :key="warning"
          class="flex gap-2 rounded-md bg-warning-soft p-3 text-sm text-warning-foreground"
        >
          <TriangleAlert class="mt-0.5 size-4 shrink-0" />
          <span class="text-pretty">{{ warning }}</span>
        </li>
      </ul>
    </template>
  </section>
</template>
