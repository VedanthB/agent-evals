<script setup lang="ts">
import { computed } from 'vue';
import { RotateCw, TriangleAlert } from '@lucide/vue';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';

const props = defineProps<{
  /** What failed to load, e.g. "this experiment". */
  what: string;
  error: unknown;
}>();
const emit = defineEmits<{ retry: [] }>();

const notFound = computed(() => props.error instanceof ApiError && props.error.status === 404);
const message = computed(() =>
  props.error instanceof Error ? props.error.message : 'Something went wrong.',
);
</script>

<template>
  <div
    role="alert"
    class="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-14 text-center bg-card"
  >
    <span
      class="flex size-10 items-center justify-center rounded-full bg-warning-soft text-warning-foreground"
    >
      <TriangleAlert class="size-5" />
    </span>
    <div class="space-y-1">
      <p class="font-medium">
        {{ notFound ? `We couldn't find ${what}` : `Couldn't load ${what}` }}
      </p>
      <p class="max-w-[60ch] text-sm text-muted-foreground">{{ message }}</p>
    </div>
    <Button v-if="!notFound" variant="outline" size="sm" @click="emit('retry')">
      <RotateCw /> Try again
    </Button>
    <slot />
  </div>
</template>
