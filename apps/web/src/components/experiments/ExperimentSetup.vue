<script setup lang="ts">
import { computed } from 'vue';
import { suiteDisplayName } from '@/lib/display-names';
import type { ExperimentDefinitionView, ExperimentReport } from '@agent-evals/contracts';
import { taskTagLabel } from '@/components/tasks/task-tags';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { dateTime, duration, taskSlug, usd } from '@/lib/format';
import { taskPath } from '@/lib/paths';
import ConfigDiff from './ConfigDiff.vue';

const props = defineProps<{ report: ExperimentReport; definition: ExperimentDefinitionView }>();
const memoryCount = computed(() => props.definition.suite.definition.scenario.memory.length);
const profileCount = computed(() => props.definition.suite.definition.scenario.userProfile.length);
const elapsed = computed(() => {
  const { startedAt, finishedAt } = props.report.experiment;
  return startedAt && finishedAt
    ? duration(new Date(finishedAt).getTime() - new Date(startedAt).getTime())
    : null;
});

const hash = (value: string) => value.slice(0, 12);
</script>

<template>
  <div class="grid min-w-0 grid-cols-1 gap-8">
    <section aria-labelledby="setup-configs" class="space-y-3">
      <div>
        <h2 id="setup-configs" class="text-base">Agent settings</h2>
        <p class="mt-1 text-sm text-muted-foreground">
          Every setting that changes the agent’s behaviour, as it was when the experiment started.
        </p>
      </div>
      <ConfigDiff
        mode="all"
        :baseline="definition.configs.baseline.definition"
        :candidate="definition.configs.candidate.definition"
      />
    </section>

    <section aria-labelledby="setup-plan" class="grid gap-6 lg:grid-cols-2">
      <div class="space-y-3">
        <h2 id="setup-plan" class="text-base">Plan</h2>
        <dl class="divide-y rounded-lg border text-sm bg-card">
          <div
            class="grid grid-cols-[minmax(6rem,1fr)_minmax(0,2fr)] sm:grid-cols-[10rem_minmax(0,1fr)] gap-4 px-4 py-3"
          >
            <dt class="text-muted-foreground">Hypothesis</dt>
            <dd class="text-pretty">{{ report.hypothesis }}</dd>
          </div>
          <div
            class="grid grid-cols-[minmax(6rem,1fr)_minmax(0,2fr)] sm:grid-cols-[10rem_minmax(0,1fr)] gap-4 px-4 py-3"
          >
            <dt class="text-muted-foreground">Suite</dt>
            <dd>
              <RouterLink
                :to="`/suites/${definition.suite.definition.id}`"
                class="font-medium hover:underline"
              >
                {{
                  suiteDisplayName(definition.suite.definition.id, definition.suite.definition.name)
                }}
              </RouterLink>
              <p
                class="mt-0.5 line-clamp-3 text-pretty text-muted-foreground"
                :title="definition.suite.definition.description"
              >
                {{ definition.suite.definition.description }}
              </p>
            </dd>
          </div>
          <div
            class="grid grid-cols-[minmax(6rem,1fr)_minmax(0,2fr)] gap-4 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)]"
          >
            <dt class="text-muted-foreground">Starting memory</dt>
            <dd v-if="memoryCount || profileCount">
              {{ memoryCount }} memory {{ memoryCount === 1 ? 'entry' : 'entries' }} ·
              {{ profileCount }} user-profile {{ profileCount === 1 ? 'entry' : 'entries' }}
              <p class="mt-0.5 text-muted-foreground">
                Loaded at the start of each trial for setups with memory on.
              </p>
            </dd>
            <dd v-else>Empty at the start of each trial.</dd>
          </div>
          <div
            class="grid grid-cols-[minmax(6rem,1fr)_minmax(0,2fr)] sm:grid-cols-[10rem_minmax(0,1fr)] gap-4 px-4 py-3"
          >
            <dt class="text-muted-foreground">Trials per task</dt>
            <dd class="tabular-nums">{{ report.experiment.trialsPerTask }}</dd>
          </div>
          <div
            class="grid grid-cols-[minmax(6rem,1fr)_minmax(0,2fr)] sm:grid-cols-[10rem_minmax(0,1fr)] gap-4 px-4 py-3"
          >
            <dt class="text-muted-foreground">Budget</dt>
            <dd class="tabular-nums">
              {{ usd(report.experiment.budgetUsd) }}
              <span class="text-muted-foreground"
                >· runs stop once the next ones would exceed it</span
              >
            </dd>
          </div>
          <div
            v-if="elapsed"
            class="grid grid-cols-[minmax(6rem,1fr)_minmax(0,2fr)] gap-4 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)]"
          >
            <dt class="text-muted-foreground">Elapsed time</dt>
            <dd class="tabular-nums">{{ elapsed }}</dd>
          </div>
        </dl>
      </div>

      <div class="space-y-3">
        <h2 class="text-base">Snapshot</h2>
        <dl class="divide-y rounded-lg border text-sm bg-card">
          <div class="px-4 py-3 text-pretty text-muted-foreground">
            Saved when the experiment was created. The suite’s starting memory, task prompts, input
            files, checks and agent settings are all part of this snapshot.
          </div>
          <div
            class="grid grid-cols-[minmax(6rem,1fr)_minmax(0,2fr)] gap-4 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)]"
          >
            <dt class="text-muted-foreground">Created</dt>
            <dd>{{ dateTime(report.experiment.createdAt) }}</dd>
          </div>
          <div
            class="grid grid-cols-[minmax(6rem,1fr)_minmax(0,2fr)] sm:grid-cols-[10rem_minmax(0,1fr)] gap-4 px-4 py-3"
          >
            <dt class="text-muted-foreground">Hermes Agent</dt>
            <dd class="font-mono text-xs leading-5 break-all">
              <template v-if="definition.hermes.version === 'unavailable'"
                ><span class="font-sans text-sm text-muted-foreground"
                  >Not recorded (no Hermes runtime when created)</span
                ></template
              >
              <template v-else
                >{{ definition.hermes.version }} · {{ definition.hermes.commit }}</template
              >
            </dd>
          </div>
          <div
            class="grid grid-cols-[minmax(6rem,1fr)_minmax(0,2fr)] sm:grid-cols-[10rem_minmax(0,1fr)] gap-4 px-4 py-3"
          >
            <dt class="text-muted-foreground">Suite and selected tasks hash</dt>
            <dd class="font-mono text-xs leading-5 break-all">
              {{ hash(definition.suite.contentHash) }}
            </dd>
          </div>
          <div
            class="grid grid-cols-[minmax(6rem,1fr)_minmax(0,2fr)] sm:grid-cols-[10rem_minmax(0,1fr)] gap-4 px-4 py-3"
          >
            <dt class="text-muted-foreground">Baseline hash</dt>
            <dd class="font-mono text-xs leading-5 break-all">
              {{ hash(definition.configs.baseline.contentHash) }}
            </dd>
          </div>
          <div
            class="grid grid-cols-[minmax(6rem,1fr)_minmax(0,2fr)] sm:grid-cols-[10rem_minmax(0,1fr)] gap-4 px-4 py-3"
          >
            <dt class="text-muted-foreground">Candidate hash</dt>
            <dd class="font-mono text-xs leading-5 break-all">
              {{ hash(definition.configs.candidate.contentHash) }}
            </dd>
          </div>
        </dl>
      </div>
    </section>

    <section aria-labelledby="setup-tasks" class="space-y-3">
      <h2 id="setup-tasks" class="text-base">
        Tasks <span class="font-normal text-muted-foreground">{{ definition.tasks.length }}</span>
      </h2>
      <div class="overflow-hidden rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Task</TableHead>
              <TableHead>Tags</TableHead>
              <TableHead class="text-right">Content hash</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="task in definition.tasks" :key="task.id">
              <TableCell>
                <RouterLink
                  :to="{ path: taskPath(task.id), query: { experiment: report.experiment.id } }"
                  class="font-medium hover:underline"
                >
                  {{ task.title }}
                </RouterLink>
                <span class="ml-2 font-mono text-xs text-muted-foreground">{{
                  taskSlug(task.id)
                }}</span>
              </TableCell>
              <TableCell class="text-muted-foreground">{{
                task.tags.map(taskTagLabel).join(' · ') || '—'
              }}</TableCell>
              <TableCell class="text-right font-mono text-xs text-muted-foreground">{{
                hash(task.contentHash)
              }}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </section>
  </div>
</template>
