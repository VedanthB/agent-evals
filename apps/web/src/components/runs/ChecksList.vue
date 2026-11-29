<script setup lang="ts">
import { computed } from 'vue';
import { ChevronRight, CircleCheck, CircleX } from '@lucide/vue';
import type { Check, CheckResultRow } from '@agent-evals/contracts';
import SectionHeading from '@/components/common/SectionHeading.vue';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { percent } from '@/lib/format';
import { cn } from '@/lib/utils';
import CheckEvidence from './CheckEvidence.vue';

const props = defineProps<{
  checks: CheckResultRow[];
  /** The task's check definitions, for descriptions; optional because the task may be gone. */
  definitions?: Check[];
  live?: boolean;
}>();

/** Failed required checks first: they are why a run failed. */
const ordered = computed(() =>
  [...props.checks].sort((a, b) => {
    const rank = (check: CheckResultRow) => (check.passed ? 2 : check.required ? 0 : 1);
    return rank(a) - rank(b);
  }),
);

const describe = (checkId: string) =>
  props.definitions?.find((check) => check.id === checkId)?.description;
const passedCount = computed(() => props.checks.filter((check) => check.passed).length);
const requiredCount = computed(() => props.checks.filter((check) => check.required).length);
</script>

<template>
  <section aria-labelledby="checks-heading" class="space-y-3">
    <SectionHeading
      id="checks-heading"
      title="Checks"
      :description="requiredCount ? 'A run must pass every required check.' : undefined"
    >
      <span v-if="checks.length" class="tabular-nums"
        >{{ passedCount }} of {{ checks.length }} passed</span
      >
    </SectionHeading>
    <p
      v-if="checks.length === 0"
      class="rounded-lg border border-dashed bg-card p-4 text-sm text-muted-foreground"
    >
      {{
        live
          ? 'Checks run after the agent finishes.'
          : 'The run ended before checks could score it.'
      }}
    </p>
    <ul v-else v-auto-animate class="divide-y rounded-lg border bg-card">
      <li v-for="check in ordered" :key="check.id">
        <Collapsible :default-open="!check.passed" v-slot="{ open }">
          <CollapsibleTrigger
            class="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40"
          >
            <CircleCheck
              v-if="check.passed"
              class="mt-0.5 size-4 shrink-0 text-success-foreground"
              aria-label="Passed"
            />
            <CircleX
              v-else
              class="mt-0.5 size-4 shrink-0 text-danger-foreground"
              aria-label="Failed"
            />
            <span class="min-w-0 flex-1">
              <span class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span class="font-mono text-[13px] font-medium wrap-anywhere">{{
                  check.checkId
                }}</span>
                <span class="text-xs text-muted-foreground">
                  {{ check.type }} · {{ check.required ? 'required' : 'optional'
                  }}<template v-if="check.weight !== 1"> · weight {{ check.weight }}</template>
                </span>
              </span>
              <span
                v-if="describe(check.checkId)"
                class="mt-0.5 block text-sm text-pretty text-muted-foreground"
              >
                {{ describe(check.checkId) }}
              </span>
            </span>
            <span
              class="shrink-0 text-sm tabular-nums"
              :class="check.passed ? 'text-muted-foreground' : 'font-medium text-danger-foreground'"
            >
              {{ percent(check.score) }}
            </span>
            <ChevronRight
              :class="
                cn(
                  'mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform',
                  open && 'rotate-90',
                )
              "
              aria-hidden="true"
            />
          </CollapsibleTrigger>
          <CollapsibleContent class="px-4 pb-4 pl-11">
            <CheckEvidence :check="check" />
          </CollapsibleContent>
        </Collapsible>
      </li>
    </ul>
  </section>
</template>
