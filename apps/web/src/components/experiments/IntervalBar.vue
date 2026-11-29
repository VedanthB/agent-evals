<script setup lang="ts">
import { computed } from 'vue';
import { points } from '@/lib/format';

const props = defineProps<{
  /** Candidate minus baseline, as a fraction (0.12 = 12 percentage points). */
  estimate: number;
  low: number;
  high: number;
}>();

const domain = computed(() =>
  Math.max(0.1, Math.ceil(Math.max(Math.abs(props.low), Math.abs(props.high)) * 10) / 10),
);
const x = (value: number) => `${(0.5 + value / (2 * domain.value)) * 100}%`;
const label = computed(
  () =>
    `Candidate minus baseline: ${points(props.estimate, 1)}. 95% confidence interval: ${points(props.low, 1)} to ${points(props.high, 1)}.`,
);
</script>

<template>
  <figure class="min-w-0 rounded-lg border bg-subtle px-4 py-4 sm:px-5">
    <figcaption class="text-sm font-medium">Pass-rate difference in percentage points</figcaption>
    <div role="img" :aria-label="label" class="mt-2">
      <div class="relative mx-2 h-12" aria-hidden="true">
        <span class="absolute inset-x-0 top-1/2 h-px bg-mark" />
        <span class="absolute inset-y-1 left-1/2 border-l border-dashed border-muted-foreground" />
        <span
          class="absolute top-1/2 h-3 -translate-y-1/2 border-x-2 border-primary-strong"
          :style="{ left: x(low), width: `calc(${x(high)} - ${x(low)})` }"
        >
          <span class="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-primary-strong" />
        </span>
        <span
          class="absolute top-1/2 size-3 -translate-1/2 rounded-full bg-primary-strong ring-2 ring-subtle"
          :style="{ left: x(estimate) }"
        />
      </div>
      <div class="mx-2 grid grid-cols-3 gap-2 text-xs text-muted-foreground" aria-hidden="true">
        <span
          ><strong class="block tabular-nums">{{ points(-domain, 0, false) }}</strong> Baseline
          higher</span
        >
        <span class="text-center"
          ><strong class="block text-foreground">0</strong> No difference</span
        >
        <span class="text-right"
          ><strong class="block tabular-nums">{{ points(domain, 0, false) }}</strong> Candidate
          higher</span
        >
      </div>
    </div>
    <div
      class="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground"
      aria-hidden="true"
    >
      <span class="inline-flex items-center gap-2">
        <span class="size-2 rounded-full bg-primary-strong" /> Observed difference
        <strong class="font-medium text-foreground tabular-nums">{{ points(estimate, 1) }}</strong>
      </span>
      <span class="inline-flex items-center gap-2">
        <span class="h-0.5 w-4 bg-primary-strong" /> 95% confidence interval
        <strong class="font-medium text-foreground tabular-nums">
          {{ points(low, 1, false) }} to {{ points(high, 1) }}
        </strong>
      </span>
    </div>
  </figure>
</template>
