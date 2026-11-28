<script setup lang="ts">
import { motion } from 'motion-v';
import type { LucideIcon } from '@lucide/vue';
import { stagger } from '@/lib/motion';

/** One numbered part of the task anatomy; the slot holds the real task's content for it. */
defineProps<{ step: number; icon: LucideIcon; title: string; hint: string }>();
</script>

<template>
  <motion.li
    class="flex flex-col gap-2 rounded-md bg-subtle p-4"
    :initial="{ opacity: 0, y: 8 }"
    :animate="{ opacity: 1, y: 0 }"
    :transition="stagger(step - 1)"
  >
    <span class="flex items-center gap-2">
      <span
        class="flex size-7 items-center justify-center rounded-md bg-primary/10 text-primary-strong"
      >
        <component :is="icon" class="size-4" aria-hidden="true" />
      </span>
      <span class="text-sm font-semibold">{{ step }}. {{ title }}</span>
    </span>
    <span class="text-xs text-muted-foreground">{{ hint }}</span>
    <slot />
  </motion.li>
</template>
