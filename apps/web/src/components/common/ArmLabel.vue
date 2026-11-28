<script setup lang="ts">
import type { Arm } from '@agent-evals/contracts';
import { armStyle } from '@/lib/labels';
import { cn } from '@/lib/utils';

defineProps<{
  arm: Arm;
  /** Shown after the arm name, e.g. the config's name. */
  name?: string;
  /** Show only the name, keeping the coloured marker. */
  nameOnly?: boolean;
}>();
</script>

<template>
  <span class="inline-flex min-w-0 items-center gap-1.5">
    <span :class="cn('size-2 shrink-0 rounded-[2px]', armStyle[arm].fill)" aria-hidden="true" />
    <span v-if="!nameOnly" :class="cn('font-medium', armStyle[arm].text)">{{
      armStyle[arm].label
    }}</span>
    <span v-else class="sr-only">{{ armStyle[arm].label }}:</span>
    <span v-if="name" :class="cn('truncate', !nameOnly && 'text-muted-foreground')">{{
      name
    }}</span>
  </span>
</template>
