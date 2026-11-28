<script setup lang="ts">
/**
 * A section's title with its explanation underneath (never floated far to the right, where
 * the eye loses it) and optional actions or a summary on the right.
 */
defineProps<{ id: string; title: string; description?: string }>();
</script>

<template>
  <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
    <div class="min-w-0 space-y-1">
      <h2 :id="id" class="text-base">{{ title }}</h2>
      <p v-if="description" class="max-w-[75ch] text-sm text-pretty text-muted-foreground">
        {{ description }}
      </p>
    </div>
    <div
      v-if="$slots.default"
      class="flex shrink-0 items-center gap-2 text-sm text-muted-foreground"
    >
      <slot />
    </div>
  </div>
</template>
