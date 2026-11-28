<script setup lang="ts">
import { runOutcome } from '@/lib/labels';
import { cn } from '@/lib/utils';

const shown = ['passed', 'failed', 'errored', 'cancelled', 'running', 'queued'] as const;
</script>

<template>
  <ul
    class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground"
    aria-label="Legend"
  >
    <li v-for="key in shown" :key="key" class="flex items-center gap-1.5">
      <span
        :class="
          cn(
            'size-3 rounded-[3px] border-[1.5px]',
            runOutcome[key].cell,
            key === 'running' && 'animate-none',
          )
        "
        aria-hidden="true"
      />
      {{ runOutcome[key].label }}
    </li>
  </ul>
</template>
