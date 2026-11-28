<script setup lang="ts">
import { computed } from 'vue';
import CodeBlock from '@/components/common/CodeBlock.vue';
import { reflow } from '@/lib/format';

/** The run's messages as Hermes recorded them (OpenAI format, system prompt left out). */
const props = defineProps<{ messages: Record<string, unknown>[] }>();

interface ToolCall {
  id?: string;
  function?: { name?: string; arguments?: string };
}

const text = (content: unknown): string => {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        typeof part === 'object' && part && 'text' in part
          ? String((part as { text: unknown }).text)
          : '',
      )
      .join('\n');
  }
  return content === null || content === undefined ? '' : JSON.stringify(content, null, 2);
};

function prettyArgs(raw: string | undefined) {
  if (!raw) return '';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

const rows = computed(() =>
  props.messages.map((message, index) => ({
    index,
    role: String(message.role ?? 'unknown'),
    // The prompt is hard-wrapped in its YAML file; rejoin it for reading.
    content: message.role === 'user' ? reflow(text(message.content)) : text(message.content),
    toolCalls: (Array.isArray(message.tool_calls) ? message.tool_calls : []) as ToolCall[],
    name: typeof message.name === 'string' ? message.name : undefined,
  })),
);

const roleLabel: Record<string, string> = { user: 'User', assistant: 'Agent', tool: 'Tool result' };
</script>

<template>
  <ol class="space-y-4">
    <li v-for="row in rows" :key="row.index" class="space-y-1.5">
      <p class="text-xs font-medium text-muted-foreground">
        {{ roleLabel[row.role] ?? row.role
        }}<template v-if="row.name">
          · <span class="font-mono">{{ row.name }}</span></template
        >
      </p>
      <div
        v-if="row.content && row.role !== 'tool'"
        :class="[
          'rounded-lg border px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap',
          row.role === 'user' ? 'bg-sidebar' : 'bg-background',
        ]"
        v-text="row.content"
      />
      <CodeBlock v-else-if="row.content" :code="row.content" wrap class="max-h-72" />
      <div v-for="(call, callIndex) in row.toolCalls" :key="call.id ?? callIndex" class="space-y-1">
        <p class="text-xs text-muted-foreground">
          Calls <span class="font-mono font-medium text-foreground">{{ call.function?.name }}</span>
        </p>
        <CodeBlock :code="prettyArgs(call.function?.arguments)" wrap class="max-h-72" />
      </div>
    </li>
  </ol>
</template>
