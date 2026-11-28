<script setup lang="ts">
import { Search, X } from '@lucide/vue';
import { Input } from '@/components/ui/input';

defineProps<{ label: string; placeholder?: string }>();
const model = defineModel<string>({ default: '' });
</script>

<template>
  <div class="relative">
    <Search
      class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
    />
    <Input
      v-model="model"
      type="search"
      :placeholder="placeholder"
      :aria-label="label"
      class="h-8 w-56 pr-8 pl-8 [&::-webkit-search-cancel-button]:hidden"
      @keydown.esc="model = ''"
    />
    <button
      v-if="model"
      type="button"
      class="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground"
      aria-label="Clear search"
      @click="model = ''"
    >
      <X class="size-3.5" />
    </button>
  </div>
</template>
