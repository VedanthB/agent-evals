<script setup lang="ts">
import { computed } from 'vue';
import type { RunDetailView } from '@agent-evals/contracts';
import InfoTip from '@/components/common/InfoTip.vue';
import { count, duration, percent, tokens, usd } from '@/lib/format';

/** The run's numbers in one row; a summary line, not a set of tiles. */
const props = defineProps<{ run: RunDetailView }>();

const costNote: Record<string, string> = {
  actual: 'Cost reported by the provider.',
  estimated: 'Estimated by Hermes from token counts and list prices.',
  included: 'No charge: the mock model is free.',
  unknown: 'The provider did not report a cost.',
};

const facts = computed(() => [
  { label: 'Score', value: percent(props.run.score), hint: 'Weighted mean of the check scores.' },
  {
    label: 'Cost',
    value: usd(props.run.costUsd),
    hint: props.run.costStatus ? costNote[props.run.costStatus] : undefined,
  },
  { label: 'Duration', value: duration(props.run.durationMs) },
  { label: 'Turns', value: count(props.run.turns), hint: 'Model calls in this run.' },
  { label: 'Tool calls', value: count(props.run.toolCalls) },
  {
    label: 'Tokens',
    value: props.run.usage
      ? `${tokens(props.run.usage.inputTokens)} in · ${tokens(props.run.usage.outputTokens)} out`
      : '—',
    hint: props.run.usage?.cacheReadTokens
      ? `${tokens(props.run.usage.cacheReadTokens)} read from the prompt cache.`
      : undefined,
  },
  {
    label: 'Agent stopped',
    value: stopReason(props.run.exitReason),
    hint: 'Why the agent stopped working: on its own, at its turn or time limit, or cancelled. Stopping on its own says nothing about whether the work is right; the checks decide that.',
  },
]);

/** Hermes's exit reason in words; anything unrecognised is shown as Hermes wrote it. */
function stopReason(reason: string | null) {
  const words: Record<string, string> = {
    completed: 'On its own',
    max_iterations: 'Turn limit',
    max_turns: 'Turn limit',
    wall_clock_timeout: 'Time limit',
    timeout: 'Time limit',
    cancelled: 'Cancelled',
    stopped: 'Stopped early',
  };
  return reason === null ? '—' : (words[reason] ?? reason);
}
</script>

<template>
  <dl class="flex flex-wrap gap-x-8 gap-y-3 rounded-lg border px-5 py-3.5 text-sm bg-card">
    <div v-for="fact in facts" :key="fact.label" class="min-w-0 space-y-0.5">
      <dt class="flex items-center gap-1 text-xs text-muted-foreground">
        {{ fact.label }}
        <InfoTip v-if="fact.hint" :text="fact.hint" :label="`About ${fact.label}`" />
      </dt>
      <dd class="truncate font-medium tabular-nums">{{ fact.value }}</dd>
    </div>
  </dl>
</template>
