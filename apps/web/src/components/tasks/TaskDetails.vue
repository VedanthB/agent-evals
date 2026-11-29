<script setup lang="ts">
import type { Check, TaskDefinition } from '@agent-evals/contracts';
import PromptContent from '@/components/common/PromptContent.vue';
import { cn } from '@/lib/utils';

/** What a task asks and how it is scored: shared by the task page and the side panel. */
defineProps<{ definition: TaskDefinition; compact?: boolean }>();

/** One line on what a check verifies, from its parameters. */
function rule(check: Check): string {
  switch (check.type) {
    case 'command':
      return `Runs “${check.run}” in the workspace; exit code 0 passes (limit ${check.timeoutSeconds} s).`;
    case 'answer': {
      const verb = {
        equals: 'equals',
        contains: 'contains',
        regex: 'matches',
        number: 'contains the number',
        json: 'is JSON equal to',
      }[check.match];
      const expected =
        typeof check.expected === 'string' ? `“${check.expected}”` : JSON.stringify(check.expected);
      return `The final reply ${verb} ${expected}${check.match === 'number' && check.tolerance ? ` ± ${check.tolerance}` : ''}.`;
    }
    case 'file-exists':
      return `${check.path} exists.`;
    case 'file-text':
      return `${check.path} matches the expected output exactly.`;
    case 'file-regex':
      return `${check.path} ${check.negate ? 'does not match' : 'matches'} /${check.pattern}/${check.flags}.`;
    case 'file-json':
      return `${check.path} holds the expected JSON${check.tolerance ? ` (numbers within ${check.tolerance})` : ''}.`;
    case 'unchanged':
      return `${check.paths.join(', ')} ${check.paths.length === 1 ? 'is' : 'are'} left unchanged.`;
    case 'trajectory': {
      const call = (r: { tool: string; arg?: string; pattern?: string }) =>
        `${r.tool}${r.pattern ? ` with ${r.arg ?? 'an argument'} matching /${r.pattern}/` : ''}`;
      const parts = [
        ...check.require.map((r) => `must call ${call(r)}`),
        ...check.forbid.map((r) => `must not call ${call(r)}`),
        check.maxToolCalls ? `at most ${check.maxToolCalls} tool calls` : '',
        check.workspaceOnly ? 'file tools stay inside the workspace' : '',
      ].filter(Boolean);
      return `The agent ${parts.join('; ')}.`;
    }
  }
}
</script>

<template>
  <div
    :class="
      cn('grid items-start gap-8', !compact && 'lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]')
    "
  >
    <div class="min-w-0 space-y-6">
      <section class="space-y-3">
        <div class="space-y-1">
          <h2 class="text-base">Task prompt</h2>
          <p class="text-sm text-muted-foreground">
            Both agents receive these instructions in each trial.
          </p>
        </div>
        <PromptContent :text="definition.prompt" :compact="compact" />
      </section>
    </div>

    <div class="min-w-0 space-y-6">
      <slot name="after-prompt" />
      <section class="space-y-3">
        <div>
          <h2 class="text-base">How it’s scored</h2>
          <p class="mt-1 text-sm text-pretty text-muted-foreground">
            The task passes when every required check passes. The score averages all checks using
            their weights, so a failed task can still earn partial credit.
          </p>
        </div>
        <ol class="divide-y rounded-lg border text-sm bg-card">
          <li v-for="check in definition.checks" :key="check.id" class="space-y-1.5 px-4 py-3">
            <div class="flex flex-wrap items-baseline justify-between gap-2">
              <span class="font-mono text-[13px] font-medium [overflow-wrap:anywhere]">{{
                check.id
              }}</span>
              <span class="text-xs text-muted-foreground">
                {{ check.type }} · {{ check.required ? 'required' : 'optional'
                }}<template v-if="check.weight !== 1"> · weight {{ check.weight }}</template>
              </span>
            </div>
            <p v-if="check.description" class="text-pretty">{{ check.description }}</p>
            <p
              v-if="!check.description || check.type !== 'command'"
              class="text-xs leading-relaxed text-pretty break-words text-muted-foreground"
            >
              {{ rule(check) }}
            </p>
          </li>
        </ol>
        <div v-if="definition.notes" class="space-y-1 rounded-lg border bg-card px-4 py-3">
          <h3 class="text-sm">What this task tests</h3>
          <p class="text-sm leading-relaxed text-pretty text-muted-foreground">
            {{ definition.notes }}
          </p>
        </div>
        <template v-if="compact && definition.referenceAnswer">
          <h3 class="pt-3 text-sm">Reference reply</h3>
          <p
            class="rounded-lg border bg-card px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap"
          >
            {{ definition.referenceAnswer }}
          </p>
        </template>
      </section>
    </div>
  </div>
</template>
