<script setup lang="ts">
import { computed } from 'vue';
import { ArrowRight, CircleCheck, FileText, MessageSquareText, Trophy } from '@lucide/vue';
import type { TaskRow } from '@agent-evals/contracts';
import { reflow } from '@/lib/format';
import { taskPath } from '@/lib/paths';
import TaskAnatomyStep from './TaskAnatomyStep.vue';

/**
 * What a task is, shown on a real one: the instructions the agent gets, the files it starts
 * with, the checks that grade what it leaves behind, and the rule that turns checks into a
 * pass or a fail.
 */
const props = defineProps<{ task: TaskRow }>();

const firstParagraph = computed(() => reflow(props.task.definition.prompt).split('\n\n')[0] ?? '');
const files = computed(() => Object.keys(props.task.files.fixtures));
</script>

<template>
  <section aria-labelledby="anatomy-heading" class="rounded-lg border bg-card p-5">
    <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="anatomy-heading" class="text-base">What a task is</h2>
        <p class="mt-1 max-w-[70ch] text-sm text-pretty text-muted-foreground">
          One job for the agent, with an automatic grader. Here is a real one,
          <span class="font-medium text-foreground">“{{ task.title }}”</span>, taken apart.
        </p>
      </div>
      <RouterLink
        :to="taskPath(task.id)"
        class="inline-flex items-center gap-1 text-sm font-medium text-primary-strong hover:underline"
      >
        Open this task <ArrowRight class="size-3.5" aria-hidden="true" />
      </RouterLink>
    </div>

    <ol class="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      <TaskAnatomyStep
        :step="1"
        :icon="MessageSquareText"
        title="Instructions"
        hint="What the agent is asked to do"
      >
        <p class="line-clamp-5 text-[13px] leading-snug text-pretty">{{ firstParagraph }}</p>
      </TaskAnatomyStep>

      <TaskAnatomyStep
        :step="2"
        :icon="FileText"
        title="Starting files"
        hint="Copied into its private workspace"
      >
        <ul class="space-y-1">
          <li v-for="file in files" :key="file" class="font-mono text-[13px]">{{ file }}</li>
          <li v-if="files.length === 0" class="text-[13px] text-muted-foreground">
            An empty workspace
          </li>
        </ul>
      </TaskAnatomyStep>

      <TaskAnatomyStep
        :step="3"
        :icon="CircleCheck"
        title="Checks"
        hint="Run after it stops; it never sees them"
      >
        <ul class="space-y-2">
          <li
            v-for="check in task.definition.checks"
            :key="check.id"
            class="text-[13px] leading-snug"
          >
            <span class="font-mono font-medium">{{ check.id }}</span>
            <span class="text-muted-foreground">
              · {{ check.type }} · {{ check.required ? 'required' : 'optional' }}</span
            >
            <span v-if="check.description" class="block text-pretty text-muted-foreground">{{
              check.description
            }}</span>
          </li>
        </ul>
      </TaskAnatomyStep>

      <TaskAnatomyStep
        :step="4"
        :icon="Trophy"
        title="Result"
        hint="How checks become pass or fail"
      >
        <p class="text-[13px] leading-snug text-pretty">
          <span class="font-medium">Passed</span> when every required check passes. The
          <span class="font-medium">score</span> is the weighted mean of all checks, so partial
          progress still shows. An experiment runs each task several times per config.
        </p>
      </TaskAnatomyStep>
    </ol>
  </section>
</template>
