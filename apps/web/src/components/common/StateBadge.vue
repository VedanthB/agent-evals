<script setup lang="ts">
import { Badge } from '@/components/ui/badge';
import type { StateStyle } from '@/lib/labels';
import { cn } from '@/lib/utils';

defineProps<{
  state: StateStyle;
  /** Spins the icon, for states in progress. */
  spin?: boolean;
  /** Overrides the state's label. */
  label?: string;
  class?: string;
}>();
</script>

<template>
  <Badge
    variant="outline"
    :class="
      cn('h-6 gap-1.5 border-transparent px-2 font-medium', state.soft, state.text, $props.class)
    "
  >
    <component
      :is="state.icon"
      :class="cn('size-3.5!', spin && 'motion-safe:animate-spin')"
      aria-hidden="true"
    />
    {{ label ?? state.label }}
  </Badge>
</template>
