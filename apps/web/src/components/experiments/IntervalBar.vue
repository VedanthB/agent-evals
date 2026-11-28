<script setup lang="ts">
import { computed, useId, useTemplateRef } from 'vue';
import { useElementSize } from '@vueuse/core';
import type { Verdict } from '@agent-evals/contracts';
import { points } from '@/lib/format';

const props = defineProps<{
  /** Candidate minus baseline, as a fraction (0.12 = 12 points). */
  estimate: number | null;
  low: number | null;
  high: number | null;
  /** Smallest difference this experiment would usually detect; shaded around zero. */
  detectable?: number | null;
  verdict: Verdict;
}>();

const container = useTemplateRef<HTMLDivElement>('container');
const hatchId = `hatch-${useId()}`;
const { width } = useElementSize(container);

const HEIGHT = 72;
const PAD_X = 20;
const BAR_Y = 26;
const AXIS_Y = 46;

const steps = [0.1, 0.2, 0.25, 0.4, 0.5, 0.6, 0.8, 1];

/** A symmetric domain around zero that fits the interval with some room. */
const domain = computed(() => {
  const extent = Math.max(
    Math.abs(props.low ?? 0),
    Math.abs(props.high ?? 0),
    Math.abs(props.estimate ?? 0),
    props.detectable ?? 0,
    0.08,
  );
  return steps.find((step) => step >= extent * 1.15) ?? 1;
});

const x = (value: number) => {
  const plot = Math.max(width.value - PAD_X * 2, 1);
  return PAD_X + ((value + domain.value) / (2 * domain.value)) * plot;
};

const ticks = computed(() => {
  const d = domain.value;
  return [-d, -d / 2, 0, d / 2, d];
});

const tone = computed(
  () =>
    ({
      better: 'var(--success)',
      worse: 'var(--danger)',
      equivalent: 'var(--muted-foreground)',
      no_difference: 'var(--muted-foreground)',
      insufficient_data: 'var(--warning)',
    })[props.verdict],
);

const clamp = (value: number) => Math.max(-domain.value, Math.min(domain.value, value));

const label = computed(() => {
  if (props.estimate === null || Number.isNaN(props.estimate)) return 'No difference measured yet';
  const base = `Difference ${points(props.estimate)}`;
  return props.low === null || props.high === null
    ? `${base}; no interval`
    : `${base}, 95% interval ${points(props.low)} to ${points(props.high)}`;
});
</script>

<template>
  <div ref="container" class="w-full">
    <svg
      v-if="width > 0"
      :width="width"
      :height="HEIGHT"
      role="img"
      :aria-label="label"
      class="block overflow-visible"
    >
      <defs>
        <pattern
          :id="hatchId"
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--mark)" stroke-width="1.5" />
        </pattern>
      </defs>
      <!-- Differences this experiment would usually miss. -->
      <rect
        v-if="detectable"
        :x="x(-Math.min(detectable, domain))"
        :y="8"
        :width="x(Math.min(detectable, domain)) - x(-Math.min(detectable, domain))"
        :height="AXIS_Y - 8"
        rx="3"
        :fill="`url(#${hatchId})`"
        stroke="var(--mark)"
      />
      <line :x1="PAD_X" :x2="width - PAD_X" :y1="AXIS_Y" :y2="AXIS_Y" stroke="var(--border)" />
      <g v-for="tick in ticks" :key="tick">
        <line :x1="x(tick)" :x2="x(tick)" :y1="AXIS_Y" :y2="AXIS_Y + 4" stroke="var(--border)" />
        <text
          :x="x(tick)"
          :y="AXIS_Y + 18"
          text-anchor="middle"
          class="fill-muted-foreground text-xs tabular-nums"
        >
          {{ tick === 0 ? '0' : points(tick, 0, false) }}
        </text>
      </g>
      <!-- Zero: no difference. -->
      <line
        :x1="x(0)"
        :x2="x(0)"
        y1="4"
        :y2="AXIS_Y"
        stroke="var(--foreground)"
        stroke-opacity="0.35"
        stroke-dasharray="3 3"
      />
      <template v-if="estimate !== null && !Number.isNaN(estimate)">
        <rect
          v-if="low !== null && high !== null"
          :x="x(clamp(low))"
          :y="BAR_Y - 4"
          :width="Math.max(x(clamp(high)) - x(clamp(low)), 2)"
          height="8"
          rx="4"
          :fill="tone"
          fill-opacity="0.28"
          :stroke="tone"
          stroke-opacity="0.6"
        />
        <circle
          :cx="x(clamp(estimate))"
          :cy="BAR_Y"
          r="6"
          :fill="tone"
          stroke="var(--background)"
          stroke-width="2"
        />
      </template>
    </svg>
    <div v-else :style="{ height: `${HEIGHT}px` }" />
  </div>
</template>
