<script setup lang="ts">
import { computed } from 'vue';
import { cn } from '@/lib/utils';

const props = defineProps<{
  code: string;
  /** Wrap long lines instead of scrolling sideways. */
  wrap?: boolean;
  /** Number the lines, for file contents. */
  lineNumbers?: boolean;
  class?: string;
}>();

const lines = computed(() => props.code.replace(/\n$/, '').split('\n'));
</script>

<template>
  <pre
    :class="
      cn(
        'overflow-auto rounded-md border bg-sidebar p-3 font-mono text-xs leading-5 text-foreground',
        wrap ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : 'whitespace-pre',
        props.class,
      )
    "
  ><template v-if="lineNumbers"><span
      v-for="(line, index) in lines"
      :key="index"
      class="flex"
    ><span class="mr-4 inline-block w-8 shrink-0 text-right text-muted-foreground/70 select-none">{{ index + 1 }}</span><span class="min-w-0">{{ line || ' ' }}</span></span></template><template v-else>{{ code }}</template></pre>
</template>
