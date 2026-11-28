<script setup lang="ts">
import { useRouter } from 'vue-router';
import type { RunSummary } from '@agent-evals/contracts';
import ArmLabel from '@/components/common/ArmLabel.vue';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { taskSlug, timeAgo } from '@/lib/format';

/** The newest failed runs: the quickest way to learn what agents get wrong. */
defineProps<{
  runs: RunSummary[];
  titles: Map<string, string>;
  experimentName: (id: string) => string;
}>();

const router = useRouter();

function open(event: MouseEvent, id: string) {
  if ((event.target as HTMLElement).closest('a') || event.metaKey || event.ctrlKey) return;
  void router.push(`/runs/${id}`);
}
</script>

<template>
  <section aria-labelledby="failures-heading" class="rounded-lg border bg-card">
    <div class="border-b px-5 py-4">
      <h2 id="failures-heading" class="text-base">Recent failures</h2>
      <p class="mt-1 text-sm text-muted-foreground">
        Open one to see the failing check, its evidence and each step the agent took.
      </p>
    </div>
    <p v-if="runs.length === 0" class="px-5 py-6 text-sm text-muted-foreground">
      No failed runs yet.
    </p>
    <Table v-else>
      <TableHeader>
        <TableRow>
          <TableHead class="pl-5">Task</TableHead>
          <TableHead>Config</TableHead>
          <TableHead>Failed check</TableHead>
          <TableHead class="pr-5 text-right">When</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow
          v-for="run in runs"
          :key="run.id"
          class="cursor-pointer"
          @click="open($event, run.id)"
        >
          <TableCell class="max-w-80 pl-5">
            <RouterLink :to="`/runs/${run.id}`" class="block truncate font-medium hover:underline">
              {{ titles.get(run.taskId) ?? taskSlug(run.taskId) }}
            </RouterLink>
            <span class="block truncate text-xs text-muted-foreground">{{
              experimentName(run.experimentId)
            }}</span>
          </TableCell>
          <TableCell><ArmLabel :arm="run.arm" /></TableCell>
          <TableCell class="max-w-48 truncate font-mono text-xs text-muted-foreground">
            {{ run.failedChecks[0] ?? '—'
            }}<template v-if="run.failedChecks.length > 1">
              +{{ run.failedChecks.length - 1 }}</template
            >
          </TableCell>
          <TableCell class="pr-5 text-right text-muted-foreground">{{
            timeAgo(run.finishedAt)
          }}</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  </section>
</template>
