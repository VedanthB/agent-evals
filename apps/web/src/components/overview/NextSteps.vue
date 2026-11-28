<script setup lang="ts">
import { computed } from 'vue';
import { CircleCheck, CircleDashed } from '@lucide/vue';
import type { ConfigRow, ExperimentSummary, HealthInfo } from '@agent-evals/contracts';
import { hasInspectedRun } from '@/lib/journey';
import { cn } from '@/lib/utils';

/**
 * The path from first look to a real comparison, ticked off from what has actually
 * happened, so a newcomer always knows the next useful thing to do.
 */
const props = defineProps<{
  experiments: ExperimentSummary[];
  configs: ConfigRow[];
  health: HealthInfo | undefined;
  latestFailure?: string;
}>();

const providerOf = computed(
  () => new Map(props.configs.map((config) => [config.id, config.definition.model.provider])),
);

const steps = computed(() => [
  {
    title: 'Run your first experiment',
    text: 'The two mock agents are free and finish in under a minute.',
    done: props.experiments.some((e) => e.status === 'completed'),
    cta: 'Start it',
    to: '/experiments/new?baseline=mock-sloppy&candidate=mock-careful&suite=agency-core',
  },
  {
    title: 'See why a run failed',
    text: 'Open a failed run: the failing check, its evidence and every step.',
    done: hasInspectedRun(),
    cta: 'Open one',
    to: props.latestFailure ? `/runs/${props.latestFailure}` : '/experiments',
  },
  {
    title: 'Make a variant of a config',
    text: 'Duplicate a config and change one thing, such as adding a skill.',
    done: props.configs.some((config) => config.source === 'ui'),
    cta: 'Duplicate',
    to: '/configs/new?from=haiku-baseline',
  },
  {
    title: 'Connect real models',
    text: 'Add OPENROUTER_API_KEY to .env and restart, so OpenRouter configs can run.',
    done: props.health?.openRouterConfigured ?? false,
    cta: null,
    to: null,
  },
  {
    title: 'Compare two real models',
    text: 'For example Haiku against Sonnet: is the larger model worth its cost?',
    done: props.experiments.some(
      (e) =>
        providerOf.value.get(e.baselineConfigId) === 'openrouter' ||
        providerOf.value.get(e.candidateConfigId) === 'openrouter',
    ),
    cta: 'Plan it',
    to: '/experiments/new?baseline=haiku-baseline&candidate=sonnet-baseline&suite=agency-core',
  },
]);

const doneCount = computed(() => steps.value.filter((step) => step.done).length);
</script>

<template>
  <section aria-labelledby="next-heading" class="rounded-lg border bg-card">
    <div class="flex items-center justify-between gap-3 border-b px-5 py-4">
      <h2 id="next-heading" class="text-base">Next steps</h2>
      <span class="text-xs text-muted-foreground tabular-nums"
        >{{ doneCount }} of {{ steps.length }} done</span
      >
    </div>
    <ol class="divide-y">
      <li v-for="step in steps" :key="step.title" class="flex gap-3 px-5 py-3">
        <CircleCheck
          v-if="step.done"
          class="mt-0.5 size-4 shrink-0 text-success-foreground"
          aria-label="Done"
        />
        <CircleDashed
          v-else
          class="mt-0.5 size-4 shrink-0 text-muted-foreground"
          aria-label="To do"
        />
        <div class="min-w-0 flex-1">
          <p
            :class="
              cn(
                'text-sm font-medium',
                step.done && 'text-muted-foreground line-through decoration-zinc-300',
              )
            "
          >
            {{ step.title }}
          </p>
          <p
            v-if="!step.done"
            class="mt-0.5 text-xs leading-snug text-pretty text-muted-foreground"
          >
            {{ step.text }}
          </p>
        </div>
        <RouterLink
          v-if="!step.done && step.cta && step.to"
          :to="step.to"
          class="shrink-0 self-center text-xs font-medium text-primary hover:underline"
          >{{ step.cta }}</RouterLink
        >
      </li>
    </ol>
  </section>
</template>
