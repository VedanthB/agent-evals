<script setup lang="ts">
import { computed, ref } from 'vue';
import { Braces, Copy, TextAlignStart } from '@lucide/vue';
import { useClipboard } from '@vueuse/core';
import CodeBlock from '@/components/common/CodeBlock.vue';
import { Button } from '@/components/ui/button';
import { renderPrompt } from '@/lib/prompt';

defineOptions({ inheritAttrs: false });
const props = defineProps<{ text: string; compact?: boolean }>();
const raw = ref(false);
const { copy, copied, isSupported } = useClipboard();

const rendered = computed(() => renderPrompt(props.text));
</script>

<template>
  <div class="min-w-0 overflow-hidden rounded-lg border bg-card" v-bind="$attrs">
    <div class="flex flex-wrap items-center justify-end gap-1 border-b bg-subtle px-2 py-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        :aria-label="raw ? 'Show formatted text' : 'Show raw text'"
        @click="raw = !raw"
      >
        <TextAlignStart v-if="raw" aria-hidden="true" />
        <Braces v-else aria-hidden="true" />
        {{ raw ? 'Formatted' : 'Raw text' }}
      </Button>
      <Button v-if="isSupported" type="button" variant="ghost" size="sm" @click="copy(text)">
        <Copy aria-hidden="true" /> {{ copied ? 'Copied' : 'Copy text' }}
      </Button>
    </div>
    <CodeBlock v-if="raw" :code="text" class="max-h-[34rem] rounded-none border-0 px-4 py-4" wrap />
    <!-- Markdown disables raw HTML and URL-producing rules. Text tokens are escaped. -->
    <!-- eslint-disable-next-line vue/no-v-html -->
    <div v-else class="prompt-prose px-4 py-4 sm:px-5" :class="{ compact }" v-html="rendered" />
  </div>
</template>

<style scoped>
.prompt-prose {
  line-height: 1.7;
  font-size: 0.875rem;
  overflow-wrap: anywhere;
  max-width: 86ch;
}

.prompt-prose.compact {
  font-size: 0.8125rem;
}

.prompt-prose :deep(> :not(:last-child)) {
  margin-block-end: 0.8rem;
}

.prompt-prose :deep(h1),
.prompt-prose :deep(h2),
.prompt-prose :deep(h3),
.prompt-prose :deep(h4),
.prompt-prose :deep(h5),
.prompt-prose :deep(h6) {
  margin-block-start: 1rem;
  font-size: 1em;
  font-weight: 650;
}

.prompt-prose :deep(ol),
.prompt-prose :deep(ul) {
  padding-inline-start: 1.5rem;
}

.prompt-prose :deep(ol) {
  list-style: decimal;
}

.prompt-prose :deep(ul) {
  list-style: disc;
}

.prompt-prose :deep(li + li),
.prompt-prose :deep(li > :is(ol, ul)) {
  margin-block-start: 0.3rem;
}

.prompt-prose :deep(li::marker) {
  color: var(--muted-foreground);
}

.prompt-prose :deep(code) {
  padding: 0.1em 0.25em;
  border-radius: 0.2em;
  background: var(--subtle);
  font-size: 0.9em;
}

.prompt-prose :deep(pre) {
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: 0.4rem;
  background: var(--subtle);
  padding: 0.65rem 0.8rem;
}

.prompt-prose :deep(pre code) {
  padding: 0;
}

.prompt-prose :deep(blockquote) {
  border-inline-start: 2px solid var(--border);
  padding-inline-start: 0.75rem;
  color: var(--muted-foreground);
}
</style>
