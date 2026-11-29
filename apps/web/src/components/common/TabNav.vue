<script setup lang="ts">
import { motion } from 'motion-v';
import { injectTabsRootContext } from 'reka-ui';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { spring } from '@/lib/motion';

/**
 * A line-style tab bar whose underline slides to the selected tab. Use inside `<Tabs>`, which
 * owns the selected value; `id` keeps the underline separate from other tab bars on the page.
 */
defineProps<{
  id: string;
  tabs: { value: string; label: string; count?: number }[];
  wrap?: boolean;
}>();
const root = injectTabsRootContext();
</script>

<template>
  <TabsList
    variant="line"
    class="w-full min-w-0 justify-start border-b pb-[5px]"
    :class="wrap ? 'flex-wrap gap-y-1 group-data-horizontal/tabs:h-auto' : 'overflow-x-auto'"
  >
    <TabsTrigger
      v-for="tab in tabs"
      :key="tab.value"
      :value="tab.value"
      class="relative flex-none px-2 after:hidden sm:px-3"
      :class="wrap && 'min-h-8'"
    >
      {{ tab.label }}
      <span v-if="tab.count !== undefined" class="text-muted-foreground tabular-nums">{{
        tab.count
      }}</span>
      <motion.span
        v-if="root.modelValue.value === tab.value"
        :layout-id="`${id}-underline`"
        class="absolute inset-x-0 -bottom-1 h-0.5 rounded-full bg-primary"
        :transition="spring"
        aria-hidden="true"
      />
    </TabsTrigger>
  </TabsList>
</template>
