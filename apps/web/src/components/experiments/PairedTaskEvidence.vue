<script setup lang="ts">
import { ArrowRight, ArrowUpRight, FileText } from '@lucide/vue';
import type { Arm, MatrixTask, MatrixTrial } from '@agent-evals/contracts';
import ArmLabel from '@/components/common/ArmLabel.vue';
import OutcomeBadge from '@/components/common/OutcomeBadge.vue';
import { Button } from '@/components/ui/button';
import { armStyle, outcomeKey, runOutcome } from '@/lib/labels';
import { taskPath } from '@/lib/paths';

export interface TaskExample {
  task: MatrixTask;
  baseline: MatrixTrial;
  candidate: MatrixTrial;
}

defineProps<{
  experimentId: string;
  example?: TaskExample;
  inMatrix?: boolean;
  setupNames?: Record<Arm, string>;
}>();

const arms: Arm[] = ['baseline', 'candidate'];
const trialLabel = (arm: Arm, trial: MatrixTrial) =>
  `${armStyle[arm].label} trial ${trial.trial}, ${runOutcome[outcomeKey(trial.status, trial.outcome)].label}`;
</script>

<template>
  <section
    :aria-labelledby="inMatrix ? 'matrix-pair-heading' : 'overview-pair-heading'"
    class="min-w-0 rounded-lg border bg-card"
  >
    <div class="space-y-2 px-4 py-4 sm:px-5">
      <component
        :is="inMatrix ? 'h3' : 'h2'"
        :id="inMatrix ? 'matrix-pair-heading' : 'overview-pair-heading'"
        class="text-base"
      >
        Matched trial
      </component>
      <template v-if="example">
        <p class="text-sm font-medium text-pretty">{{ example.task.title }}</p>
        <p class="text-sm text-muted-foreground">
          Trial {{ example.baseline.trial }} on the same saved task.
        </p>
      </template>
      <p v-else class="text-sm text-pretty text-muted-foreground">
        A matched example appears when both setups have a judged run for the same task and trial.
      </p>
    </div>

    <div
      v-if="example"
      class="divide-y border-t"
      :class="inMatrix && 'sm:grid sm:grid-cols-2 sm:divide-x sm:divide-y-0'"
    >
      <RouterLink
        v-for="arm in arms"
        :key="arm"
        :to="`/runs/${example[arm].runId}`"
        :aria-label="trialLabel(arm, example[arm])"
        class="group flex min-h-11 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 text-sm hover:bg-subtle focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring sm:px-5"
      >
        <span class="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <ArmLabel :arm="arm" />
          <span v-if="setupNames" class="text-muted-foreground">{{ setupNames[arm] }}</span>
        </span>
        <span class="flex shrink-0 items-center gap-2">
          <OutcomeBadge :status="example[arm].status" :outcome="example[arm].outcome" />
          <span
            v-if="!inMatrix"
            class="ml-2 text-xs font-medium text-primary-strong"
            aria-hidden="true"
          >
            Open run
          </span>
          <ArrowUpRight
            class="size-3.5 text-muted-foreground group-hover:text-primary-strong"
            aria-hidden="true"
          />
        </span>
      </RouterLink>
    </div>

    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-2 sm:px-5">
      <Button v-if="example" variant="link" class="px-0" as-child>
        <RouterLink
          :to="{ path: taskPath(example.task.taskId), query: { experiment: experimentId } }"
        >
          <FileText aria-hidden="true" /> View task snapshot
        </RouterLink>
      </Button>
      <Button v-if="!inMatrix" variant="link" class="px-0" as-child>
        <RouterLink
          :to="{
            path: `/experiments/${experimentId}`,
            query: {
              tab: 'tasks',
              focusTask: example?.task.taskId,
              focusTrial: example ? String(example.baseline.trial) : undefined,
            },
            hash: '#task-results',
          }"
        >
          {{ example ? 'Open task evidence' : 'View all task results' }}
          <ArrowRight aria-hidden="true" />
        </RouterLink>
      </Button>
    </div>
  </section>
</template>
