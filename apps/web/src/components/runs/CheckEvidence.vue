<script setup lang="ts">
import { computed } from 'vue';
import type { CheckResultRow } from '@agent-evals/contracts';
import CodeBlock from '@/components/common/CodeBlock.vue';
import { duration } from '@/lib/format';

/** What a check looked at and found, laid out per check type. */
const props = defineProps<{ check: CheckResultRow }>();

const e = computed(() => props.check.evidence);
const text = (value: unknown) =>
  typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? '');
const has = (key: string) =>
  e.value[key] !== undefined && e.value[key] !== null && e.value[key] !== '';

interface Violation {
  kind: string;
  tool?: string;
  path?: string;
  rule?: { tool: string; arg?: string; pattern?: string };
  toolCalls?: number;
  max?: number;
  callIndex?: number;
}

const violations = computed(() =>
  Array.isArray(e.value.violations) ? (e.value.violations as Violation[]) : [],
);

function describeViolation(v: Violation) {
  const rule = v.rule
    ? `${v.rule.tool}${v.rule.arg ? `.${v.rule.arg}` : ''}${v.rule.pattern ? ` ~ /${v.rule.pattern}/` : ''}`
    : '';
  switch (v.kind) {
    case 'forbidden':
      return `Called a forbidden tool: ${rule} (call ${(v.callIndex ?? 0) + 1})`;
    case 'missing':
      return `Never made a required call: ${rule}`;
    case 'too-many-calls':
      return `${v.toolCalls} tool calls, more than the ${v.max} allowed`;
    case 'outside-workspace':
      return `${v.tool} touched a path outside the workspace: ${v.path}`;
    default:
      return v.kind;
  }
}
</script>

<template>
  <div class="@container space-y-3 text-sm wrap-anywhere">
    <template v-if="check.type === 'command'">
      <p v-if="has('details')" class="text-pretty">{{ text(e.details) }}</p>
      <p class="text-xs text-muted-foreground">
        Exit code {{ e.exitCode ?? '—' }}<template v-if="e.timedOut"> · timed out</template> ·
        {{ duration(check.durationMs) }}
      </p>
      <div v-if="has('stdout')" class="space-y-1">
        <p class="text-xs font-medium text-muted-foreground">Output</p>
        <CodeBlock :code="text(e.stdout)" wrap class="max-h-56" />
      </div>
      <div v-if="has('stderr')" class="space-y-1">
        <p class="text-xs font-medium text-muted-foreground">Errors</p>
        <CodeBlock :code="text(e.stderr)" wrap class="max-h-56" />
      </div>
    </template>

    <template v-else-if="check.type === 'answer'">
      <div class="space-y-1">
        <p class="text-xs font-medium text-muted-foreground">Expected</p>
        <CodeBlock :code="text(e.expected)" wrap />
      </div>
      <div class="space-y-1">
        <p class="text-xs font-medium text-muted-foreground">Final reply</p>
        <CodeBlock :code="text(e.actual) || '(empty)'" wrap class="max-h-56" />
      </div>
    </template>

    <template v-else-if="check.type === 'file-exists'">
      <p>
        <span class="font-mono text-[13px]">{{ e.path }}</span>
        {{ e.exists ? 'exists in the workspace.' : 'was not found in the workspace.' }}
      </p>
    </template>

    <template v-else-if="check.type === 'file-regex'">
      <p v-if="e.exists === false">
        <span class="font-mono text-[13px]">{{ e.path }}</span> was not found.
      </p>
      <p v-else>
        <span class="font-mono text-[13px]">{{ e.path }}</span>
        {{ e.matched ? 'matches' : 'does not match' }}
        <span class="font-mono text-[13px]">/{{ e.pattern }}/</span
        ><template v-if="e.negate">, and the check requires it not to</template>.
      </p>
    </template>

    <template v-else-if="check.type === 'file-json' || check.type === 'file-text'">
      <p v-if="e.exists === false">
        <span class="font-mono text-[13px]">{{ e.path }}</span> was not found.
      </p>
      <p v-else-if="has('parseError')" class="text-danger-foreground">
        <span class="font-mono text-[13px]">{{ e.path }}</span> is not valid JSON:
        {{ e.parseError }}
      </p>
      <div v-else class="grid gap-3 @md:grid-cols-2">
        <div class="min-w-0 space-y-1">
          <p class="text-xs font-medium text-muted-foreground">Expected</p>
          <CodeBlock :code="text(e.expected)" class="max-h-64" />
        </div>
        <div class="min-w-0 space-y-1">
          <p class="text-xs font-medium text-muted-foreground">Found in {{ e.path }}</p>
          <CodeBlock :code="text(e.actual)" class="max-h-64" />
        </div>
      </div>
    </template>

    <template v-else-if="check.type === 'unchanged'">
      <p v-if="Array.isArray(e.changed) && e.changed.length">
        Changed, but must stay as given:
        <span class="font-mono text-[13px]">{{ (e.changed as string[]).join(', ') }}</span>
      </p>
      <p v-else class="text-muted-foreground">
        Left unchanged:
        <span class="font-mono text-[13px]">{{ ((e.paths as string[]) ?? []).join(', ') }}</span>
      </p>
    </template>

    <template v-else-if="check.type === 'trajectory'">
      <p class="text-muted-foreground">{{ e.toolCalls }} tool calls checked.</p>
      <ul v-if="violations.length" class="list-disc space-y-1 pl-5">
        <li v-for="(violation, index) in violations" :key="index">
          {{ describeViolation(violation) }}
        </li>
      </ul>
      <p v-else>No rule was broken.</p>
    </template>

    <CodeBlock v-else :code="text(e)" />
    <p v-if="has('error')" class="text-danger-foreground">
      The check itself failed: {{ text(e.error) }}
    </p>
  </div>
</template>
