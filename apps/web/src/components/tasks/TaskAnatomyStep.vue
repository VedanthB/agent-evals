<script setup lang="ts">
import type { LucideIcon } from '@lucide/vue';

/** One numbered part of the task anatomy; the slot holds the real task's content for it. */
defineProps<{ step: number; icon: LucideIcon; title: string; hint: string }>();
</script>

<template>
  <li class="flex flex-col gap-2 rounded-md bg-subtle p-4">
    <span class="flex items-center gap-2">
      <span
        class="flex size-7 items-center justify-center rounded-md bg-primary-soft text-primary-strong"
      >
        <component :is="icon" class="size-4" aria-hidden="true" />
      </span>
      <span class="font-mono text-xs text-muted-foreground">{{ step }}</span>
    </span>
    <span class="text-sm font-semibold">{{ title }}</span>
    <span class="text-xs text-muted-foreground">{{ hint }}</span>
    <slot />
  </li>
</template>
