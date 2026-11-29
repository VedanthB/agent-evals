<script setup lang="ts">
import { ChevronRight } from '@lucide/vue';
import { Badge } from '@/components/ui/badge';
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
import type { TaskCatalogEntry } from './task-catalog';

defineProps<{ tasks: TaskCatalogEntry[]; compact?: boolean }>();
const openRow = useRowLink();
</script>

<template>
  <Table>
    <TableHeader>
      <TableRow>
        <TableHead class="pl-5">Task</TableHead>
        <TableHead v-if="!compact" class="hidden sm:table-cell">Tags</TableHead>
        <TableHead class="w-10"><span class="sr-only">Open task</span></TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow
        v-for="task in tasks"
        :key="task.id"
        class="group cursor-pointer"
        @click="openRow($event, taskPath(task.id))"
      >
        <TableCell class="pl-5 whitespace-normal">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <RouterLink
              :to="taskPath(task.id)"
              class="inline-flex min-h-6 items-center font-medium group-hover:text-primary-strong hover:underline"
            >
              {{ task.title }}
            </RouterLink>
            <Badge v-if="task.source === 'ui'" variant="secondary" class="px-1.5">Local task</Badge>
            <Badge v-else-if="task.source === 'snapshot'" variant="outline" class="px-1.5"
              >Archived</Badge
            >
          </div>
          <p
            v-if="!compact && task.tags.length"
            class="mt-0.5 text-xs text-muted-foreground sm:hidden"
          >
            {{ task.tags.join(' · ') }}
          </p>
        </TableCell>
        <TableCell
          v-if="!compact"
          class="hidden text-xs whitespace-normal text-muted-foreground sm:table-cell"
        >
          {{ task.tags.join(' · ') }}
        </TableCell>
        <TableCell class="pr-5">
          <ChevronRight
            class="size-4 text-muted-foreground group-hover:text-primary-strong"
            aria-hidden="true"
          />
        </TableCell>
      </TableRow>
    </TableBody>
  </Table>
</template>
