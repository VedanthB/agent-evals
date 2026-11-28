<script setup lang="ts">
import type { TaskRow } from '@agent-evals/contracts';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { taskPath } from '@/lib/paths';
import { useRowLink } from '@/lib/row-link';

/** A suite's tasks: what each one measures and how many checks grade it. */
defineProps<{ tasks: TaskRow[] }>();
const openRow = useRowLink();

function checkSummary(checks: { required: boolean }[]) {
  const required = checks.filter((check) => check.required).length;
  const optional = checks.length - required;
  return optional ? `${required} required · ${optional} optional` : `${required} required`;
}
</script>

<template>
  <Table>
    <TableHeader>
      <TableRow>
        <TableHead class="w-[36%] pl-5">Task</TableHead>
        <TableHead>What it measures</TableHead>
        <TableHead class="w-44 pr-5">Checks</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow
        v-for="task in tasks"
        :key="task.id"
        class="cursor-pointer"
        @click="openRow($event, taskPath(task.id))"
      >
        <TableCell class="max-w-0 pl-5 whitespace-normal">
          <RouterLink :to="taskPath(task.id)" class="font-medium hover:underline">{{
            task.title
          }}</RouterLink>
          <div class="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
            <span class="font-mono">{{ task.slug }}</span>
            <span v-if="task.tags.length">{{ task.tags.join(' · ') }}</span>
            <span v-if="task.definition.limits.maxTurns" class="tabular-nums"
              >up to {{ task.definition.limits.maxTurns }} turns</span
            >
          </div>
        </TableCell>
        <TableCell class="whitespace-normal text-muted-foreground">
          <p class="line-clamp-2 text-pretty" :title="task.definition.notes">
            {{ task.definition.notes ?? '—' }}
          </p>
        </TableCell>
        <TableCell class="pr-5 text-muted-foreground tabular-nums">{{
          checkSummary(task.definition.checks)
        }}</TableCell>
      </TableRow>
    </TableBody>
  </Table>
</template>
