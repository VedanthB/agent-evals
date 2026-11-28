<script setup lang="ts">
import { Skeleton } from '@/components/ui/skeleton';

withDefaults(defineProps<{ rows?: number; columns?: number }>(), { rows: 5, columns: 5 });
</script>

<template>
  <div class="overflow-hidden rounded-lg border bg-card" aria-busy="true" aria-label="Loading">
    <div class="flex h-9 items-center gap-6 border-b bg-subtle px-3">
      <Skeleton v-for="column in columns" :key="column" class="h-3 flex-1" />
    </div>
    <div
      v-for="row in rows"
      :key="row"
      class="flex h-12 items-center gap-6 border-b px-3 last:border-0"
    >
      <Skeleton
        v-for="column in columns"
        :key="column"
        :class="['h-3.5 flex-1', column === 1 && 'flex-[2]']"
      />
    </div>
  </div>
</template>
