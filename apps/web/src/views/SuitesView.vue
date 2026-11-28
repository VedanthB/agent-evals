<script setup lang="ts">
import { useRouter } from 'vue-router';
import CodeBlock from '@/components/common/CodeBlock.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import TableSkeleton from '@/components/common/TableSkeleton.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useSuites } from '@/lib/queries';

const router = useRouter();
const suites = useSuites();

/** A minimal task, the shape suites/README.md documents in full. */
const example = `id: sms-follow-up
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

function open(event: MouseEvent, id: string) {
  if ((event.target as HTMLElement).closest('a') || event.metaKey || event.ctrlKey) return;
  void router.push(`/suites/${id}`);
}
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Suites' }]"
    title="Suites"
    description="A suite is a set of tasks with checks that decide pass or fail. Suites are defined as files in suites/ and loaded when the API starts."
  />

  <PageBody>
    <TableSkeleton v-if="suites.isPending.value" :columns="4" :rows="3" />
    <ErrorState
      v-else-if="suites.isError.value"
      what="suites"
      :error="suites.error.value"
      @retry="suites.refetch()"
    />
    <div v-else-if="suites.data.value" class="overflow-hidden rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead class="w-56">Suite</TableHead>
            <TableHead>Description</TableHead>
            <TableHead class="w-16 text-right">Tasks</TableHead>
            <TableHead class="w-36 text-right">Scenario memory</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow
            v-for="suite in suites.data.value"
            :key="suite.id"
            class="cursor-pointer"
            @click="open($event, suite.id)"
          >
            <TableCell>
              <RouterLink :to="`/suites/${suite.id}`" class="font-medium hover:underline">{{
                suite.name
              }}</RouterLink>
              <span class="block font-mono text-xs text-muted-foreground">{{ suite.id }}</span>
            </TableCell>
            <TableCell class="whitespace-normal text-muted-foreground">
              <p class="max-w-[90ch] text-pretty">{{ suite.description }}</p>
            </TableCell>
            <TableCell class="text-right tabular-nums">{{ suite.taskCount }}</TableCell>
            <TableCell class="text-right tabular-nums text-muted-foreground">
              {{
                suite.definition.scenario.memory.length +
                  suite.definition.scenario.userProfile.length || '—'
              }}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>

    <section
      aria-labelledby="add-task-heading"
      class="grid gap-6 rounded-lg border p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] bg-card"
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
          A task passes when every required check passes. Self-test new tasks with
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
        <CodeBlock :code="example" class="max-h-[28rem]" />
      </div>
    </section>
  </PageBody>
</template>
