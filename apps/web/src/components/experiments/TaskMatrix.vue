<script setup lang="ts">
import { computed, ref } from 'vue';
import { Equal, TrendingDown, TrendingUp } from '@lucide/vue';
import type { Arm, ExperimentReport, MatrixTask } from '@agent-evals/contracts';
import ArmLabel from '@/components/common/ArmLabel.vue';
import InfoTip from '@/components/common/InfoTip.vue';
import SearchInput from '@/components/common/SearchInput.vue';
import SectionHeading from '@/components/common/SectionHeading.vue';
import TaskSheet from '@/components/tasks/TaskSheet.vue';
import { taskMatches, taskTagLabel } from '@/components/tasks/task-tags';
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
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { points, taskSlug } from '@/lib/format';
import { agentDisplayName } from '@/lib/display-names';
import OutcomeCell from './OutcomeCell.vue';
import OutcomeLegend from './OutcomeLegend.vue';
import type { TaskExample } from '@/lib/matched-trial';
import PairedTaskEvidence from './PairedTaskEvidence.vue';

export type TaskFilter = 'all' | 'improved' | 'regressed' | 'unchanged' | 'incomplete';
type Sort = 'suite' | 'change' | 'regressed';

const props = defineProps<{
  report: ExperimentReport;
  example?: TaskExample;
  selectedTaskId?: string;
}>();
const filter = defineModel<TaskFilter>('filter', { default: 'all' });

const search = ref('');
/** The task whose prompt and checks are open in the side panel. */
const openTask = ref<string | null>(null);
const sort = ref<Sort>('suite');

const groupOf = (task: MatrixTask): Exclude<TaskFilter, 'all'> => {
  if (task.difference === null) return 'incomplete';
  if (task.difference > 0) return 'improved';
  if (task.difference < 0) return 'regressed';
  return 'unchanged';
};

const counts = computed(() => {
  const result: Record<TaskFilter, number> = {
    all: 0,
    improved: 0,
    regressed: 0,
    unchanged: 0,
    incomplete: 0,
  };
  for (const task of props.report.tasks) {
    result.all += 1;
    result[groupOf(task)] += 1;
  }
  return result;
});

const filters = computed(() =>
  (
    [
      { value: 'all', label: 'All' },
      { value: 'improved', label: 'Improved' },
      { value: 'regressed', label: 'Regressed' },
      { value: 'unchanged', label: 'Unchanged' },
      { value: 'incomplete', label: 'Incomplete' },
    ] as const
  ).filter((option) => option.value !== 'incomplete' || counts.value.incomplete > 0),
);

const visible = computed(() => {
  const term = search.value.trim().toLowerCase();
  const rows = props.report.tasks.filter((task) => {
    if (filter.value !== 'all' && groupOf(task) !== filter.value) return false;
    if (!term) return true;
    return taskMatches({ title: task.title, id: task.taskId, tags: task.tags }, term);
  });
  if (sort.value === 'suite') return rows;
  const key = (task: MatrixTask) => task.difference ?? 0;
  return [...rows].sort((a, b) =>
    sort.value === 'change' ? Math.abs(key(b)) - Math.abs(key(a)) : key(a) - key(b),
  );
});

const arms: Arm[] = ['baseline', 'candidate'];

/**
 * One task's change in passed trials, such as "+1 of 3". A single run can move it substantially.
 */
function trialChange(task: MatrixTask) {
  const { baseline, candidate } = task.arms;
  if (task.difference === null) return 'Incomplete';
  if (baseline.completed !== candidate.completed) return points(task.difference);
  const delta = candidate.passes - baseline.passes;
  return `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${Math.abs(delta)} of ${candidate.completed}`;
}
</script>

<template>
  <section id="task-results" class="scroll-mt-20 space-y-4" aria-labelledby="task-results-heading">
    <SectionHeading
      id="task-results-heading"
      title="Task results"
      description="Each row compares the same task across both setups. Open a trial square to see the run, or the task name to see its saved prompt and grading rules."
    />

    <PairedTaskEvidence
      v-if="example"
      :experiment-id="report.experiment.id"
      :example="example"
      in-matrix
    />

    <div class="flex flex-wrap items-center justify-between gap-3">
      <ToggleGroup
        :model-value="filter"
        type="single"
        variant="outline"
        :spacing="1"
        class="max-w-full flex-wrap"
        aria-label="Filter tasks by change"
        @update:model-value="(value) => (filter = (value as TaskFilter | undefined) || 'all')"
      >
        <ToggleGroupItem
          v-for="option in filters"
          :key="option.value"
          :value="option.value"
          class="gap-1.5 px-3 data-[state=on]:bg-primary-soft data-[state=on]:text-primary-strong"
        >
          {{ option.label }}
          <span class="text-muted-foreground tabular-nums in-data-[state=on]:text-foreground">{{
            counts[option.value]
          }}</span>
        </ToggleGroupItem>
      </ToggleGroup>
      <div class="flex min-w-0 flex-wrap items-center gap-2">
        <SearchInput v-model="search" label="Search tasks" placeholder="Search tasks" />
        <Select v-model="sort">
          <SelectTrigger class="w-44" aria-label="Sort tasks">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="suite">Suite order</SelectItem>
            <SelectItem value="change">Largest difference</SelectItem>
            <SelectItem value="regressed">Most regressed</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-3">
      <OutcomeLegend />
      <p class="text-xs text-muted-foreground">
        Showing {{ visible.length }} of {{ counts.all }} tasks
      </p>
    </div>
    <div class="overflow-hidden rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Task</TableHead>
            <TableHead v-for="arm in arms" :key="arm" class="min-w-32 w-[22%] py-2.5">
              <ArmLabel :arm="arm" />
              <span
                class="mt-0.5 block max-w-52 whitespace-normal text-xs font-normal text-muted-foreground"
              >
                {{ agentDisplayName(report.arms[arm].configId, report.arms[arm].configName) }}
              </span>
            </TableHead>
            <TableHead class="w-32 text-right">
              <span class="inline-flex items-center gap-1">
                Change in passes
                <InfoTip label="About the change per task">
                  The candidate’s passed trials minus the baseline’s for this task. If the setups
                  have different numbers of scored trials, the change uses percentage points.
                </InfoTip>
              </span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody v-auto-animate>
          <TableRow
            v-for="task in visible"
            :key="task.taskId"
            :class="task.taskId === selectedTaskId && 'bg-primary-soft/45 hover:bg-primary-soft/65'"
          >
            <TableCell class="min-w-36 whitespace-normal lg:max-w-0">
              <button
                type="button"
                class="text-left font-medium hover:underline"
                :aria-label="`${task.title}: show prompt and checks`"
                @click="openTask = task.taskId"
              >
                {{ task.title }}
              </button>
              <div class="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                <span class="font-mono">{{ taskSlug(task.taskId) }}</span>
                <span v-if="task.tags.length">{{ task.tags.map(taskTagLabel).join(' · ') }}</span>
              </div>
            </TableCell>
            <TableCell v-for="arm in arms" :key="arm">
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                <div class="flex flex-wrap gap-1">
                  <OutcomeCell
                    v-for="trial in task.arms[arm].trials"
                    :key="trial.runId"
                    :trial="trial"
                    :arm="arm"
                  />
                </div>
                <span class="text-xs text-muted-foreground tabular-nums">
                  {{
                    task.arms[arm].completed
                      ? `${task.arms[arm].passes}/${task.arms[arm].completed} passed`
                      : 'No judged runs'
                  }}
                </span>
              </div>
            </TableCell>
            <TableCell class="text-right">
              <span
                class="inline-flex items-center justify-end gap-1 tabular-nums [&>svg]:text-muted-foreground"
              >
                <TrendingUp
                  v-if="task.difference !== null && task.difference > 0"
                  class="size-3.5"
                  aria-hidden="true"
                />
                <TrendingDown
                  v-else-if="task.difference !== null && task.difference < 0"
                  class="size-3.5"
                  aria-hidden="true"
                />
                <Equal v-else-if="task.difference === 0" class="size-3.5" aria-hidden="true" />
                {{ trialChange(task) }}
              </span>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <Empty v-if="visible.length === 0" class="border-t py-10">
        <EmptyHeader>
          <EmptyTitle>No tasks match</EmptyTitle>
          <EmptyDescription>
            {{
              search
                ? 'Try a different search, or clear it.'
                : `No task is ${filter} in this experiment.`
            }}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </div>

    <TaskSheet :experiment-id="report.experiment.id" :task-id="openTask" @close="openTask = null" />
  </section>
</template>
