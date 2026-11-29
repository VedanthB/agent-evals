<script setup lang="ts">
import { computed } from 'vue';
import CodeBlock from '@/components/common/CodeBlock.vue';
import PromptContent from '@/components/common/PromptContent.vue';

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
    content: text(message.content),
    toolCalls: (Array.isArray(message.tool_calls) ? message.tool_calls : []) as ToolCall[],
    name: typeof message.name === 'string' ? message.name : undefined,
  })),
);

const roleLabel: Record<string, string> = { user: 'User', assistant: 'Agent', tool: 'Tool result' };
</script>

<template>
  <p
    v-if="!rows.length"
    class="rounded-lg border border-dashed bg-card p-4 text-sm text-muted-foreground"
  >
    Hermes saved no messages for this run.
  </p>
  <ol v-else class="space-y-4">
    <li v-for="row in rows" :key="row.index" class="space-y-1.5">
      <p class="text-xs font-medium text-muted-foreground">
        {{ roleLabel[row.role] ?? row.role
        }}<template v-if="row.name">
          · <span class="font-mono">{{ row.name }}</span></template
        >
      </p>
      <PromptContent
        v-if="row.content && (row.role === 'user' || row.role === 'assistant')"
        :text="row.content"
      />
      <div
        v-else-if="row.content && row.role !== 'tool'"
        class="rounded-lg border bg-background px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]"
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
