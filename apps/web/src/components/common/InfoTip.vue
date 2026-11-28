<script setup lang="ts">
import { ref } from 'vue';
import { CircleHelp } from '@lucide/vue';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

defineProps<{
  text?: string;
  /** Accessible name of the trigger, e.g. "About pass rate"; required so none reads "More information". */
  label: string;
}>();

// Opens on hover and keyboard focus like any tooltip, and on click or tap too, so the
// explanation is reachable on a tablet.
const open = ref(false);
</script>

<template>
  <Tooltip v-model:open="open" :delay-duration="200" disable-closing-trigger>
    <TooltipTrigger as-child>
      <button
        type="button"
        class="relative inline-flex size-4 shrink-0 items-center justify-center rounded-full align-[-3px] text-muted-foreground/80 transition-colors after:absolute after:-inset-1 hover:text-foreground"
        :aria-label="label"
        @click.prevent="open = !open"
      >
        <CircleHelp class="size-3.5" />
      </button>
    </TooltipTrigger>
    <TooltipContent class="max-w-72 text-pretty leading-relaxed">
      <slot>{{ text }}</slot>
    </TooltipContent>
  </Tooltip>
</template>
