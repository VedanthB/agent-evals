<script setup lang="ts">
import { computed } from 'vue';
import { ChevronDown, FileSpreadsheet } from '@lucide/vue';
import type { FileMap } from '@agent-evals/contracts';
import FileBrowser from '@/components/runs/FileBrowser.vue';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const props = withDefaults(
  defineProps<{ files: FileMap; emptyText?: string; maxRows?: number; previewOnly?: boolean }>(),
  { maxRows: 5 },
);

/** Read a short CSV preview. The file browser always keeps the original bytes accessible. */
function csvRows(content: string, limit: number): string[][] {
  const source = content.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        field += '"';
        index++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index++;
      row.push(field);
      rows.push(row);
      if (rows.length === limit) return rows;
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (quoted) return [];
  if (row.length || field) rows.push([...row, field]);
  return rows;
}

const csv = computed(() => {
  for (const [path, file] of Object.entries(props.files)) {
    if (!/\.csv$/i.test(path) || file.encoding !== 'utf8') continue;
    const [header, ...rows] = csvRows(file.content, props.maxRows + 2);
    if (!header?.length || !rows.length || rows.some((row) => row.length !== header.length))
      continue;
    return {
      path,
      header,
      rows: rows.slice(0, props.maxRows),
      truncated: rows.length > props.maxRows,
    };
  }
  return null;
});
const fileCount = computed(() => Object.keys(props.files).length);
</script>

<template>
  <Collapsible v-if="csv" class="space-y-3">
    <div class="overflow-hidden rounded-lg border bg-card">
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-4 py-2.5">
        <p class="flex min-w-0 items-center gap-2 font-mono text-xs font-medium break-all">
          <FileSpreadsheet class="size-4 shrink-0 text-primary-strong" aria-hidden="true" />
          {{ csv.path }}
        </p>
        <p class="text-xs text-muted-foreground">
          {{ csv.truncated ? `First ${maxRows} rows` : `${csv.rows.length} data rows` }}
        </p>
      </div>
      <Table
        class="font-mono text-xs"
        tabindex="0"
        role="region"
        :aria-label="`Preview of ${csv.path}`"
      >
        <TableCaption class="sr-only">Data preview of {{ csv.path }}</TableCaption>
        <TableHeader>
          <TableRow class="bg-subtle">
            <TableHead v-for="(cell, index) in csv.header" :key="index" scope="col">{{
              cell
            }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="(row, rowIndex) in csv.rows" :key="rowIndex">
            <TableCell
              v-for="(cell, colIndex) in row"
              :key="colIndex"
              class="max-w-xs whitespace-pre-wrap [overflow-wrap:anywhere]"
            >
              {{ cell }}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
    <CollapsibleTrigger v-if="!previewOnly" as-child>
      <Button variant="outline" size="sm" class="group">
        {{ fileCount === 1 ? 'Browse full file' : `Browse all ${fileCount} files` }}
        <ChevronDown class="transition-transform group-data-[state=open]:rotate-180" />
      </Button>
    </CollapsibleTrigger>
    <CollapsibleContent v-if="!previewOnly">
      <FileBrowser :files="files" :empty-text="emptyText" />
    </CollapsibleContent>
  </Collapsible>
  <FileBrowser v-else-if="!previewOnly" :files="files" :empty-text="emptyText" />
</template>
