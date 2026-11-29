<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ArrowDown, ArrowUp, ChevronsUpDown, X } from '@lucide/vue';
import type { Arm, RunOutcome, RunSummary } from '@agent-evals/contracts';
import ArmLabel from '@/components/common/ArmLabel.vue';
import OutcomeBadge from '@/components/common/OutcomeBadge.vue';
import SearchInput from '@/components/common/SearchInput.vue';
import SectionHeading from '@/components/common/SectionHeading.vue';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { count, duration, percent, taskSlug, usd } from '@/lib/format';
import { armStyle } from '@/lib/labels';
import { useQueryParam } from '@/lib/route-state';
import { useRowLink } from '@/lib/row-link';

const props = defineProps<{
  runs: RunSummary[];
  /** Task titles by task id. */
  titles: Map<string, string>;
}>();

const openRow = useRowLink();
const PAGE = 100;

// Filters live in the URL, so the Checks table can link straight to the failing runs.
const arm = useQueryParam<'all' | Arm>('arm', 'all', ['all', 'baseline', 'candidate']);
const outcome = useQueryParam<'all' | RunOutcome | 'unfinished'>('outcome', 'all', [
  'all',
  'passed',
  'failed',
  'errored',
  'cancelled',
  'unfinished',
]);
const search = useQueryParam('q', '');
const task = useQueryParam('task', '');
const check = useQueryParam('check', '');
const limit = ref(PAGE);

type SortKey = 'task' | 'score' | 'costUsd' | 'durationMs' | 'turns' | 'toolCalls';
const sortKey = ref<SortKey>('task');
const sortDir = ref<'asc' | 'desc'>('asc');

function sortBy(key: SortKey) {
  if (sortKey.value === key) sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
  else {
    sortKey.value = key;
    sortDir.value = key === 'task' ? 'asc' : 'desc';
  }
}

const filtered = computed(() => {
  const term = search.value.trim().toLowerCase();
  const rows = props.runs.filter((run) => {
    if (task.value && run.taskId !== task.value) return false;
    if (check.value && !run.failedChecks.includes(check.value)) return false;
    if (arm.value !== 'all' && run.arm !== arm.value) return false;
    if (outcome.value === 'unfinished' && run.status === 'finished') return false;
    if (outcome.value !== 'all' && outcome.value !== 'unfinished' && run.outcome !== outcome.value)
      return false;
    if (!term) return true;
    return (
      run.taskId.toLowerCase().includes(term) ||
      (props.titles.get(run.taskId) ?? '').toLowerCase().includes(term)
    );
  });
  const direction = sortDir.value === 'asc' ? 1 : -1;
  if (sortKey.value === 'task') {
    return [...rows].sort(
      (a, b) =>
        direction * a.taskId.localeCompare(b.taskId) ||
        a.arm.localeCompare(b.arm) ||
        a.trial - b.trial,
    );
  }
  const key = sortKey.value;
  // Missing values sort last in both directions.
  return [...rows].sort((a, b) => {
    const x = a[key];
    const y = b[key];
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return direction * (x - y);
  });
});

watch([arm, outcome, search, task, check], () => (limit.value = PAGE));

/** Why a run did not pass, in a few words: its error, or the checks that failed. */
function note(run: RunSummary) {
  if (run.outcome === 'errored') return run.errorKind ?? 'error';
  if (run.failedChecks.length === 0)
    return run.exitReason && run.exitReason !== 'completed' ? run.exitReason : '';
  const [first, ...rest] = run.failedChecks;
  return rest.length ? `${first} +${rest.length}` : first;
}

const shown = computed(() => filtered.value.slice(0, limit.value));

/** Turns and tool calls give way below 1280px so the table fits a tablet. */
const columns: { key: SortKey; label: string; wide?: boolean }[] = [
  { key: 'score', label: 'Score' },
  { key: 'costUsd', label: 'Cost' },
  { key: 'durationMs', label: 'Duration' },
  { key: 'turns', label: 'Turns', wide: true },
  { key: 'toolCalls', label: 'Tool calls', wide: true },
];

const ariaSort = (key: SortKey) =>
  sortKey.value === key ? (sortDir.value === 'asc' ? 'ascending' : 'descending') : 'none';
</script>

<template>
  <section class="space-y-4" aria-labelledby="experiment-runs-heading">
    <SectionHeading
      id="experiment-runs-heading"
      title="Individual runs"
      description="Each run is one attempt at a task with one setup. Open a run to see its checks and Hermes trace."
    />
    <div class="flex flex-wrap items-center gap-2">
      <SearchInput v-model="search" label="Search runs by task" placeholder="Search tasks" />
      <Select v-model="arm">
        <SelectTrigger class="w-40" aria-label="Filter by config"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Both configs</SelectItem>
          <SelectItem value="baseline">Baseline only</SelectItem>
          <SelectItem value="candidate">Candidate only</SelectItem>
        </SelectContent>
      </Select>
      <Select v-model="outcome">
        <SelectTrigger class="w-40" aria-label="Filter by outcome"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Any outcome</SelectItem>
          <SelectItem value="passed">Passed</SelectItem>
          <SelectItem value="failed">Failed</SelectItem>
          <SelectItem value="errored">Errored</SelectItem>
          <SelectItem value="cancelled">Cancelled</SelectItem>
          <SelectItem value="unfinished">Not finished</SelectItem>
        </SelectContent>
      </Select>
      <Button v-if="task" variant="secondary" size="sm" class="gap-1.5" @click="task = ''">
        Task <span class="font-mono">{{ taskSlug(task) }}</span> <X aria-label="Remove filter" />
      </Button>
      <Button v-if="check" variant="secondary" size="sm" class="gap-1.5" @click="check = ''">
        Failed check <span class="font-mono">{{ check }}</span> <X aria-label="Remove filter" />
      </Button>
      <p class="ml-auto text-sm text-muted-foreground tabular-nums">
        {{ count(filtered.length) }} of {{ count(runs.length) }} runs
      </p>
    </div>

    <div class="overflow-x-auto rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead :aria-sort="ariaSort('task')">
              <button
                type="button"
                class="inline-flex items-center gap-1 hover:text-foreground"
                @click="sortBy('task')"
              >
                Task
                <component
                  :is="
                    sortKey !== 'task' ? ChevronsUpDown : sortDir === 'asc' ? ArrowUp : ArrowDown
                  "
                  class="size-3.5"
                />
              </button>
            </TableHead>
            <TableHead>Setup</TableHead>
            <TableHead>Trial</TableHead>
            <TableHead>Outcome</TableHead>
            <TableHead
              v-for="column in columns"
              :key="column.key"
              :class="['text-right', column.wide && 'hidden xl:table-cell']"
              :aria-sort="ariaSort(column.key)"
            >
              <button
                type="button"
                class="inline-flex items-center gap-1 hover:text-foreground"
                @click="sortBy(column.key)"
              >
                {{ column.label }}
                <component
                  :is="
                    sortKey !== column.key
                      ? ChevronsUpDown
                      : sortDir === 'asc'
                        ? ArrowUp
                        : ArrowDown
                  "
                  class="size-3.5"
                />
              </button>
            </TableHead>
            <TableHead class="hidden xl:table-cell">Why</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody v-auto-animate>
          <TableRow
            v-for="run in shown"
            :key="run.id"
            class="cursor-pointer"
            @click="openRow($event, `/runs/${run.id}`)"
          >
            <TableCell class="max-w-80">
              <RouterLink
                :to="`/runs/${run.id}`"
                class="block truncate font-medium hover:underline"
                :title="`${titles.get(run.taskId) ?? ''} (${taskSlug(run.taskId)})`"
                :aria-label="`${titles.get(run.taskId) ?? taskSlug(run.taskId)}, ${armStyle[run.arm].label} trial ${run.trial}`"
              >
                {{ titles.get(run.taskId) ?? taskSlug(run.taskId) }}
              </RouterLink>
            </TableCell>
            <TableCell><ArmLabel :arm="run.arm" /></TableCell>
            <TableCell class="tabular-nums">
              {{ run.trial }}
              <span v-if="run.attempt > 1" class="text-xs text-muted-foreground"
                >· attempt {{ run.attempt }}</span
              >
            </TableCell>
            <TableCell>
              <OutcomeBadge :status="run.status" :outcome="run.outcome" />
              <span
                v-if="note(run)"
                class="mt-1 block max-w-40 truncate font-mono text-xs text-muted-foreground xl:hidden"
              >
                {{ note(run) }}
              </span>
            </TableCell>
            <TableCell class="text-right tabular-nums">{{ percent(run.score) }}</TableCell>
            <TableCell class="text-right tabular-nums">{{ usd(run.costUsd) }}</TableCell>
            <TableCell class="text-right tabular-nums">{{ duration(run.durationMs) }}</TableCell>
            <TableCell class="hidden text-right tabular-nums xl:table-cell">{{
              count(run.turns)
            }}</TableCell>
            <TableCell class="hidden text-right tabular-nums xl:table-cell">{{
              count(run.toolCalls)
            }}</TableCell>
            <TableCell
              class="hidden font-mono text-xs text-muted-foreground xl:table-cell"
              :title="
                run.errorMessage ??
                (run.failedChecks.length ? `Failed: ${run.failedChecks.join(', ')}` : undefined)
              "
            >
              <!-- A table cell ignores max-width under auto layout; a block inside it doesn't. -->
              <span class="block max-w-44 truncate">{{ note(run) }}</span>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <Empty v-if="filtered.length === 0" class="border-t py-10">
        <EmptyHeader>
          <EmptyTitle>No runs match these filters</EmptyTitle>
          <EmptyDescription>Remove a filter to see more runs.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </div>
    <div v-if="filtered.length > shown.length" class="flex justify-center">
      <Button variant="outline" @click="limit += PAGE">
        Show {{ Math.min(PAGE, filtered.length - shown.length) }} more
      </Button>
    </div>
  </section>
</template>
