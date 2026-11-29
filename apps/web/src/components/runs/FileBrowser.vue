<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { FileText } from '@lucide/vue';
import type { FileMap, StoredFile } from '@agent-evals/contracts';
import CodeBlock from '@/components/common/CodeBlock.vue';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { diffLines } from '@/lib/diff';
import { count } from '@/lib/format';
import { cn } from '@/lib/utils';

const props = defineProps<{
  files: FileMap;
  /** The files before the run; when given, each file is marked new, changed or unchanged. */
  before?: FileMap;
  emptyText?: string;
}>();

type Status = 'added' | 'modified' | 'unchanged' | 'deleted' | null;

const decode = (file: StoredFile | undefined) =>
  file && file.encoding === 'utf8' ? file.content : null;
const size = (file: StoredFile) =>
  file.encoding === 'utf8'
    ? new Blob([file.content]).size
    : Math.floor((file.content.length * 3) / 4);

const entries = computed(() => {
  const paths = new Set([
    ...Object.keys(props.files),
    ...(props.before ? Object.keys(props.before) : []),
  ]);
  const rank: Record<string, number> = { added: 0, modified: 1, deleted: 2, unchanged: 3 };
  return [...paths]
    .map((path) => {
      const now = props.files[path];
      const was = props.before?.[path];
      let status: Status = null;
      if (props.before) {
        if (!now) status = 'deleted';
        else if (!was) status = 'added';
        else
          status =
            now.content === was.content && now.encoding === was.encoding ? 'unchanged' : 'modified';
      }
      return { path, status, file: now ?? was!, bytes: size(now ?? was!) };
    })
    .sort(
      (a, b) =>
        rank[a.status ?? 'unchanged']! - rank[b.status ?? 'unchanged']! ||
        a.path.localeCompare(b.path),
    );
});

const selected = ref<string | null>(null);
watch(
  entries,
  (list) => {
    if (!selected.value || !list.some((entry) => entry.path === selected.value))
      selected.value = list[0]?.path ?? null;
  },
  { immediate: true },
);

const current = computed(() => entries.value.find((entry) => entry.path === selected.value));
const view = ref<'changes' | 'file'>('changes');
/**
 * Prose and code read best wrapped; tables (CSV, TSV) and JSON keep their columns unwrapped,
 * since a row without spaces would otherwise break mid-value. Reset per file; the toggle wins.
 */
const wrap = ref(true);
watch(selected, (path) => (wrap.value = !/\.(csv|tsv|json|jsonl)$/i.test(path ?? '')), {
  immediate: true,
});

const diff = computed(() => {
  const entry = current.value;
  if (!entry || entry.status !== 'modified') return null;
  const before = decode(props.before?.[entry.path]);
  const after = decode(props.files[entry.path]);
  return before === null || after === null ? null : diffLines(before, after);
});

const statusStyle: Record<Exclude<Status, null>, { label: string; class: string }> = {
  added: { label: 'New', class: 'text-success-foreground' },
  modified: { label: 'Changed', class: 'text-primary-strong' },
  deleted: { label: 'Deleted', class: 'text-danger-foreground' },
  unchanged: { label: 'Unchanged', class: 'text-muted-foreground' },
};
</script>

<template>
  <p
    v-if="entries.length === 0"
    class="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground bg-card"
  >
    {{ emptyText ?? 'No files.' }}
  </p>
  <div v-else class="@container overflow-hidden rounded-lg border bg-card">
    <div class="grid min-h-64 @2xl:grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)]">
      <ul
        class="max-h-40 overflow-y-auto border-b bg-subtle p-1.5 @2xl:max-h-[32rem] @2xl:border-r @2xl:border-b-0"
        aria-label="Files"
      >
        <li v-for="entry in entries" :key="entry.path">
          <button
            type="button"
            :aria-current="entry.path === selected ? 'true' : undefined"
            :title="entry.path"
            :class="
              cn(
                'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors hover:bg-sidebar-accent',
                entry.path === selected && 'bg-background shadow-xs ring-1 ring-border',
              )
            "
            @click="selected = entry.path"
          >
            <FileText class="size-3.5 shrink-0 text-muted-foreground" />
            <span
              :class="
                cn(
                  'min-w-0 flex-1 truncate font-mono',
                  entry.status === 'deleted' && 'line-through',
                )
              "
              >{{ entry.path }}</span
            >
            <span
              v-if="entry.status && entry.status !== 'unchanged'"
              :class="cn('shrink-0 text-[11px] font-medium', statusStyle[entry.status].class)"
            >
              {{ statusStyle[entry.status].label }}
            </span>
          </button>
        </li>
      </ul>

      <div v-if="current" class="min-w-0 space-y-3 p-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="min-w-0 font-mono text-[13px] font-medium wrap-anywhere">
            {{ current.path }}
            <span class="ml-2 font-sans text-xs font-normal text-muted-foreground">
              {{ count(current.bytes) }} bytes<template v-if="current.status">
                · {{ statusStyle[current.status].label.toLowerCase() }}</template
              >
            </span>
          </p>
          <div class="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              :aria-pressed="wrap"
              class="text-muted-foreground"
              @click="wrap = !wrap"
            >
              {{ wrap ? 'No wrap' : 'Wrap lines' }}
            </Button>
            <ToggleGroup
              v-if="diff"
              :model-value="view"
              type="single"
              variant="outline"
              size="sm"
              @update:model-value="(value) => value && (view = value as 'changes' | 'file')"
            >
              <ToggleGroupItem value="changes" class="px-2.5">Changes</ToggleGroupItem>
              <ToggleGroupItem value="file" class="px-2.5">File</ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>

        <p v-if="current.file.encoding === 'base64'" class="text-sm text-muted-foreground">
          Binary file; its contents are not shown.
        </p>
        <div
          v-else-if="diff && view === 'changes'"
          class="max-h-[32rem] overflow-auto rounded-md border font-mono text-xs leading-5"
          role="table"
          aria-label="Line changes"
        >
          <div
            v-for="(line, index) in diff"
            :key="index"
            role="row"
            :class="
              cn(
                'flex',
                wrap ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : 'whitespace-pre',
                line.kind === 'added' && 'bg-success-soft',
                line.kind === 'removed' && 'bg-danger-soft',
              )
            "
          >
            <span
              role="cell"
              class="w-10 shrink-0 pr-2 text-right text-muted-foreground/70 select-none"
              >{{ line.oldLine ?? '' }}</span
            >
            <span
              role="cell"
              class="w-10 shrink-0 pr-2 text-right text-muted-foreground/70 select-none"
              >{{ line.newLine ?? '' }}</span
            >
            <span
              role="cell"
              :class="
                cn(
                  'w-5 shrink-0 text-center select-none',
                  line.kind === 'added'
                    ? 'text-success-foreground'
                    : line.kind === 'removed'
                      ? 'text-danger-foreground'
                      : 'text-muted-foreground/50',
                )
              "
              :aria-label="
                line.kind === 'added' ? 'added' : line.kind === 'removed' ? 'removed' : undefined
              "
              >{{ line.kind === 'added' ? '+' : line.kind === 'removed' ? '−' : '' }}</span
            >
            <span role="cell" class="pr-4">{{ line.text || ' ' }}</span>
          </div>
        </div>
        <CodeBlock
          v-else
          :code="decode(current.file) ?? ''"
          line-numbers
          :wrap="wrap"
          class="max-h-[32rem]"
        />
      </div>
    </div>
  </div>
</template>
