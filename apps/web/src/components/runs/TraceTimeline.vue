<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  Brain,
  ChevronRight,
  CircleStop,
  FileText,
  Flag,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  SquareTerminal,
  TriangleAlert,
  Wrench,
} from '@lucide/vue';
import type { TraceEventRow, TreatmentCheck, Usage } from '@agent-evals/contracts';
import CodeBlock from '@/components/common/CodeBlock.vue';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { count, tokens, usd } from '@/lib/format';
import { usageStep } from '@/lib/usage';
import { cn } from '@/lib/utils';

const props = defineProps<{ events: TraceEventRow[]; live?: boolean }>();

type Item =
  | { kind: 'start'; key: string; at: number; version: string }
  | { kind: 'treatment'; key: string; at: number; check: TreatmentCheck }
  | {
      kind: 'model';
      key: string;
      at: number;
      index: number;
      /** The whole prompt the call read, cached or not. */
      input: number;
      /** The part of `input` read from the prompt cache. */
      cached: number;
      output: number;
      cost: number | null;
    }
  | {
      kind: 'tool';
      key: string;
      at: number;
      name: string;
      args: unknown;
      result: string | null;
      truncatedBytes: number;
      tookMs: number | null;
    }
  | { kind: 'reasoning'; key: string; at: number; text: string }
  | {
      kind: 'finish';
      key: string;
      at: number;
      exitReason: string | null;
      completed: boolean;
      error: string | null;
    }
  | { kind: 'error'; key: string; at: number; message: string; detail: string | null };

const time = (event: TraceEventRow) => new Date(event.ts).getTime();

/** One model call's share of the cumulative usage. Hermes's own cost only when it knew one. */
function modelItem(
  key: string,
  at: number,
  index: number,
  usage: Usage,
  previous: Usage | null,
): Extract<Item, { kind: 'model' }> {
  const step = usageStep(usage, previous);
  const known = usage.costUsd !== null && usage.costStatus !== 'unknown';
  return {
    kind: 'model',
    key,
    at,
    index,
    input: step.input,
    cached: step.cached,
    output: step.output,
    cost: known ? (usage.costUsd ?? 0) - (previous?.costUsd ?? 0) : null,
  };
}

const items = computed<Item[]>(() => {
  const result: Item[] = [];
  const tools = new Map<string, Extract<Item, { kind: 'tool' }>>();
  let previous: Usage | null = null;
  let calls = 0;
  for (const event of props.events) {
    const p = event.payload;
    const at = time(event);
    const key = String(event.seq);
    switch (event.type) {
      case 'run.started':
        result.push({
          kind: 'start',
          key,
          at,
          version: (p.hermes as { version?: string } | undefined)?.version ?? '',
        });
        break;
      case 'treatment.checked':
        result.push({ kind: 'treatment', key, at, check: p.check as TreatmentCheck });
        break;
      case 'model.call': {
        // Usage is cumulative; each call shows its own share.
        const usage = p.usage as Usage;
        calls += 1;
        result.push(modelItem(key, at, calls, usage, previous));
        previous = usage;
        break;
      }
      case 'tool.started': {
        const item = {
          kind: 'tool' as const,
          key,
          at,
          name: String(p.name),
          args: p.args,
          result: null,
          truncatedBytes: 0,
          tookMs: null,
        };
        tools.set(String(p.callId), item);
        result.push(item);
        break;
      }
      case 'tool.finished': {
        const item = tools.get(String(p.callId));
        if (item) {
          item.result = String(p.result ?? '');
          item.truncatedBytes = Number(p.truncatedBytes ?? 0);
          item.tookMs = at - item.at;
        }
        break;
      }
      case 'reasoning':
        result.push({ kind: 'reasoning', key, at, text: String(p.text ?? '') });
        break;
      case 'run.finished': {
        const r = (p.result ?? {}) as {
          exitReason?: string | null;
          completed?: boolean;
          error?: string | null;
          usage?: Usage;
        };
        // The runner reports each call's usage when the next step starts, so the last call
        // only shows up in the final totals.
        if (r.usage && usageStep(r.usage, previous).calls > 0) {
          calls += 1;
          result.push(modelItem(`${key}-last-call`, at, calls, r.usage, previous));
          previous = r.usage;
        }
        result.push({
          kind: 'finish',
          key,
          at,
          exitReason: r.exitReason ?? null,
          completed: r.completed ?? false,
          error: r.error ?? null,
        });
        break;
      }
      case 'runner.error':
        result.push({
          kind: 'error',
          key,
          at,
          message: String(p.message ?? 'Runner error'),
          detail: (p.detail as string | null) ?? null,
        });
        break;
    }
  }
  return result;
});

const startedAt = computed(() => (props.events.length ? time(props.events[0]!) : 0));
const offset = (at: number) => {
  const seconds = (at - startedAt.value) / 1000;
  return `+${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s`;
};

const open = ref(new Set<string>());
const expandable = computed(() =>
  items.value.filter((item) => item.kind === 'tool' || item.kind === 'reasoning'),
);
const allOpen = computed(
  () => expandable.value.length > 0 && expandable.value.every((item) => open.value.has(item.key)),
);
function toggleAll() {
  open.value = allOpen.value ? new Set() : new Set(expandable.value.map((item) => item.key));
}
function setOpen(key: string, value: boolean) {
  const next = new Set(open.value);
  if (value) next.add(key);
  else next.delete(key);
  open.value = next;
}

const FILE_TOOLS = new Set(['read_file', 'write_file', 'patch', 'search_files', 'list_files']);

/** The one argument that says what a call did, shown inline. */
function summary(name: string, args: unknown): string {
  const a = (args ?? {}) as Record<string, unknown>;
  const pick =
    name === 'terminal'
      ? a.command
      : FILE_TOOLS.has(name)
        ? (a.path ?? a.pattern)
        : name === 'skill_view'
          ? a.name
          : undefined;
  if (typeof pick === 'string') return pick;
  const json = JSON.stringify(args);
  return json && json !== '{}' ? json : '';
}

const plural = (n: number, noun: string) => `${count(n)} ${noun}${n === 1 ? '' : 's'}`;

function treatmentSummary(check: TreatmentCheck) {
  const skills = Object.keys(check.skills).length;
  const parts = [
    skills ? plural(skills, 'skill') + ' installed' : '',
    check.memory.expected
      ? `${check.memory.found} of ${check.memory.expected} memory entries verified`
      : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'no skills or memory in this config';
}

const toolIcon = (name: string) =>
  name === 'terminal' ? SquareTerminal : FILE_TOOLS.has(name) ? FileText : Wrench;
const json = (value: unknown) =>
  typeof value === 'string' ? value : JSON.stringify(value, null, 2);
</script>

<template>
  <div class="space-y-3">
    <div class="flex items-center justify-between gap-3">
      <p class="text-sm text-muted-foreground tabular-nums">
        {{ plural(items.filter((i) => i.kind === 'model').length, 'model call') }} ·
        {{ plural(items.filter((i) => i.kind === 'tool').length, 'tool call') }}
      </p>
      <Button v-if="expandable.length" variant="ghost" size="sm" @click="toggleAll">
        {{ allOpen ? 'Collapse all' : 'Expand all' }}
      </Button>
    </div>

    <p
      v-if="items.length === 0"
      class="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground bg-card"
    >
      {{ live ? 'Waiting for the first event…' : 'This run recorded no trace events.' }}
    </p>

    <ol
      v-else
      class="relative space-y-1 before:absolute before:top-3 before:bottom-3 before:left-[15px] before:w-px before:bg-border"
    >
      <li v-for="item in items" :key="item.key" class="relative">
        <!-- Expandable steps: tool calls and reasoning. -->
        <Collapsible
          v-if="item.kind === 'tool' || item.kind === 'reasoning'"
          :open="open.has(item.key)"
          @update:open="(value: boolean) => setOpen(item.key, value)"
        >
          <CollapsibleTrigger
            class="group flex w-full items-start gap-3 rounded-md py-1.5 pr-2 text-left hover:bg-muted/50"
          >
            <span
              class="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border bg-background"
            >
              <component
                :is="item.kind === 'tool' ? toolIcon(item.name) : Brain"
                class="size-4 text-muted-foreground"
              />
            </span>
            <span class="min-w-0 flex-1 pt-1.5">
              <span class="flex items-baseline gap-2">
                <span
                  v-if="item.kind === 'tool'"
                  class="shrink-0 font-mono text-[13px] font-medium"
                  >{{ item.name }}</span
                >
                <span v-else class="shrink-0 text-sm font-medium">Reasoning</span>
                <span class="truncate font-mono text-xs text-muted-foreground">
                  {{ item.kind === 'tool' ? summary(item.name, item.args) : item.text }}
                </span>
              </span>
            </span>
            <span class="shrink-0 pt-1.5 font-mono text-xs text-muted-foreground tabular-nums">
              <template v-if="item.kind === 'tool' && item.result === null && live"
                >running…</template
              >
              <template v-else>{{ offset(item.at) }}</template>
            </span>
            <ChevronRight
              :class="
                cn(
                  'mt-2 size-4 shrink-0 text-muted-foreground transition-transform',
                  open.has(item.key) && 'rotate-90',
                )
              "
              aria-hidden="true"
            />
          </CollapsibleTrigger>
          <CollapsibleContent class="space-y-3 pt-1 pb-3 pl-11">
            <template v-if="item.kind === 'tool'">
              <div class="space-y-1">
                <p class="text-xs font-medium text-muted-foreground">Arguments</p>
                <CodeBlock :code="json(item.args)" wrap class="max-h-72" />
              </div>
              <div v-if="item.result !== null" class="space-y-1">
                <p class="text-xs font-medium text-muted-foreground">
                  Result<template v-if="item.tookMs !== null"> · {{ item.tookMs }} ms</template>
                </p>
                <CodeBlock :code="item.result || '(empty)'" wrap class="max-h-96" />
                <p v-if="item.truncatedBytes" class="text-xs text-muted-foreground">
                  {{ count(item.truncatedBytes) }} more bytes were cut from this result to keep the
                  trace small.
                </p>
              </div>
            </template>
            <CodeBlock
              v-else
              :code="item.text"
              wrap
              class="max-h-96 font-sans text-sm leading-relaxed"
            />
          </CollapsibleContent>
        </Collapsible>

        <!-- Fixed steps. -->
        <div v-else class="flex items-start gap-3 py-1.5 pr-2">
          <span
            :class="
              cn(
                'relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border bg-background',
                item.kind === 'error' && 'border-danger/40 bg-danger-soft',
                item.kind === 'treatment' && !item.check.ok && 'border-warning/50 bg-warning-soft',
              )
            "
          >
            <Play v-if="item.kind === 'start'" class="size-3.5 text-muted-foreground" />
            <ShieldCheck
              v-else-if="item.kind === 'treatment' && item.check.ok"
              class="size-4 text-success-foreground"
            />
            <ShieldAlert
              v-else-if="item.kind === 'treatment'"
              class="size-4 text-warning-foreground"
            />
            <Sparkles v-else-if="item.kind === 'model'" class="size-4 text-primary-strong" />
            <Flag
              v-else-if="item.kind === 'finish' && item.completed"
              class="size-4 text-muted-foreground"
            />
            <CircleStop v-else-if="item.kind === 'finish'" class="size-4 text-warning-foreground" />
            <TriangleAlert v-else class="size-4 text-danger-foreground" />
          </span>
          <div class="min-w-0 flex-1 pt-1.5 text-sm">
            <template v-if="item.kind === 'start'">
              <span class="font-medium">Run started</span>
              <span v-if="item.version" class="ml-2 text-muted-foreground"
                >Hermes {{ item.version }}</span
              >
            </template>
            <template v-else-if="item.kind === 'treatment'">
              <span class="font-medium">{{
                item.check.ok ? 'Treatment verified' : 'Treatment check failed'
              }}</span>
              <span class="ml-2 text-muted-foreground">{{ treatmentSummary(item.check) }}</span>
            </template>
            <template v-else-if="item.kind === 'model'">
              <span class="font-medium">Model call {{ item.index }}</span>
              <span class="ml-2 text-muted-foreground tabular-nums">
                {{ tokens(item.input) }} in<template v-if="item.cached">
                  ({{ tokens(item.cached) }} cached)</template
                >
                · {{ tokens(item.output) }} out<template v-if="item.cost">
                  · {{ usd(item.cost) }}</template
                >
              </span>
            </template>
            <template v-else-if="item.kind === 'finish'">
              <span class="font-medium">{{ item.completed ? 'Finished' : 'Stopped' }}</span>
              <span v-if="item.exitReason" class="ml-2 text-muted-foreground">{{
                item.exitReason
              }}</span>
              <p v-if="item.error" class="mt-1 text-danger-foreground">{{ item.error }}</p>
            </template>
            <template v-else-if="item.kind === 'error'">
              <span class="font-medium text-danger-foreground">{{ item.message }}</span>
              <CodeBlock v-if="item.detail" :code="item.detail" wrap class="mt-2 max-h-56" />
            </template>
          </div>
          <span class="shrink-0 pt-1.5 font-mono text-xs text-muted-foreground tabular-nums">{{
            offset(item.at)
          }}</span>
        </div>
      </li>
    </ol>
  </div>
</template>
