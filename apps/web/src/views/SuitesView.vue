<script setup lang="ts">
import { computed } from 'vue';
import { ListChecks } from '@lucide/vue';
import CodeBlock from '@/components/common/CodeBlock.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import TableSkeleton from '@/components/common/TableSkeleton.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import SuiteSection from '@/components/tasks/SuiteSection.vue';
import TaskAnatomy from '@/components/tasks/TaskAnatomy.vue';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { useSuites, useTask } from '@/lib/queries';
import { exampleTaskId } from '@/lib/samples';

const suites = useSuites();
/** If the sample task was removed, the page simply opens with the suites. */
const example = useTask(exampleTaskId);

const totalTasks = computed(() =>
  suites.data.value?.reduce((sum, suite) => sum + suite.taskCount, 0),
);
const description = computed(() => {
  const counted =
    totalTasks.value === undefined
      ? ''
      : `: ${totalTasks.value} tasks in ${suites.data.value?.length} suites`;
  return `The jobs an experiment gives the agent${counted}. Each task has a grader, and an experiment runs one suite under two configs.`;
});

/** A minimal task, the shape suites/README.md documents in full. */
const sampleYaml = `id: sms-follow-up
title: Write a follow-up text for a missed call
tags: [messaging]
prompt: |
  calls.csv lists today's missed calls. Write follow_ups.json
  with one text per caller, under 160 characters.
checks:
  - id: texts-correct
    type: command
    run: node checks/texts.ts
    description: One text per caller, under 160 characters
  - id: calls-unchanged
    type: unchanged
    paths: [calls.csv]
    required: false
referenceAnswer: Wrote follow_ups.json with 6 texts.`;

const checkTypes = [
  ['command', 'A script in checks/ exits 0; it can print a score for partial credit and a reason.'],
  ['answer', 'The final reply equals, contains or matches the expected value.'],
  ['file-exists', 'A file exists in the workspace.'],
  ['file-regex', 'A file matches a pattern, or must not.'],
  ['file-json', 'A file parses and equals the expected JSON.'],
  ['unchanged', 'Files the agent must not modify are left as given.'],
  ['trajectory', 'Rules over the tool calls: required, forbidden, how many.'],
] as const;
</script>

<template>
  <PageHeader :crumbs="[{ label: 'Tasks' }]" title="Tasks" :description="description" />

  <PageBody>
    <TaskAnatomy v-if="example.data.value" :task="example.data.value" />
    <Skeleton v-else-if="example.isPending.value" class="h-72 rounded-lg" />

    <TableSkeleton v-if="suites.isPending.value" :columns="3" :rows="6" />
    <ErrorState
      v-else-if="suites.isError.value"
      what="suites"
      :error="suites.error.value"
      @retry="suites.refetch()"
    />
    <Empty
      v-else-if="suites.data.value?.length === 0"
      class="rounded-lg border border-dashed bg-card py-16"
    >
      <EmptyHeader>
        <EmptyMedia variant="icon"><ListChecks /></EmptyMedia>
        <EmptyTitle>No suites loaded</EmptyTitle>
        <EmptyDescription class="max-w-md">
          Suites are folders under suites/ and load when the API starts. Add one as described below,
          then restart.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
    <template v-else-if="suites.data.value">
      <SuiteSection v-for="suite in suites.data.value" :key="suite.id" :suite="suite" />
    </template>

    <section
      aria-labelledby="add-task-heading"
      class="grid gap-6 rounded-lg border bg-card p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
    >
      <div class="space-y-4">
        <div>
          <h2 id="add-task-heading" class="text-base">Adding a task</h2>
          <p class="mt-1 max-w-[65ch] text-sm text-pretty text-muted-foreground">
            Tasks are plain files, reviewed like code. Each is a folder under
            <span class="font-mono text-[13px] text-foreground"
              >suites/&lt;suite&gt;/tasks/&lt;task&gt;/</span
            >:
          </p>
        </div>
        <dl class="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-2 text-sm">
          <dt class="font-mono text-[13px]">task.yaml</dt>
          <dd class="text-muted-foreground">The prompt, limits and checks.</dd>
          <dt class="font-mono text-[13px]">fixtures/</dt>
          <dd class="text-muted-foreground">Files the agent starts with.</dd>
          <dt class="font-mono text-[13px]">checks/</dt>
          <dd class="text-muted-foreground">
            Scoring scripts, copied in only after the agent stops.
          </dd>
          <dt class="font-mono text-[13px]">solution/</dt>
          <dd class="text-muted-foreground">
            A correct result; the self-test proves it passes every check.
          </dd>
        </dl>
        <div class="space-y-2">
          <h3 class="text-sm">Check types</h3>
          <ul class="space-y-1.5 text-sm">
            <li
              v-for="[type, meaning] in checkTypes"
              :key="type"
              class="grid grid-cols-[7rem_1fr] gap-x-4"
            >
              <span class="font-mono text-[13px]">{{ type }}</span>
              <span class="text-muted-foreground">{{ meaning }}</span>
            </li>
          </ul>
        </div>
        <p class="max-w-[65ch] text-sm text-pretty text-muted-foreground">
          Self-test new tasks with
          <span class="font-mono text-[13px] text-foreground"
            >pnpm --filter @agent-evals/api test:suites</span
          >, then restart with
          <span class="font-mono text-[13px] text-foreground">docker compose up --build</span> to
          load them. The full guide is
          <span class="font-mono text-[13px] text-foreground">suites/README.md</span>.
        </p>
      </div>
      <div class="min-w-0 space-y-2">
        <h3 class="text-sm">Example task.yaml</h3>
        <CodeBlock :code="sampleYaml" class="max-h-[28rem]" />
      </div>
    </section>
  </PageBody>
</template>
