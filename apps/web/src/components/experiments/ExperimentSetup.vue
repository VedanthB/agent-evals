<script setup lang="ts">
import type { ExperimentDefinitionView, ExperimentReport } from '@agent-evals/contracts';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { taskSlug, usd } from '@/lib/format';
import ConfigDiff from './ConfigDiff.vue';

defineProps<{ report: ExperimentReport; definition: ExperimentDefinitionView }>();

const hash = (value: string) => value.slice(0, 12);
</script>

<template>
  <div class="grid gap-8">
    <section aria-labelledby="setup-configs" class="space-y-3">
      <div>
        <h2 id="setup-configs" class="text-base">Configs</h2>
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
          <div class="grid grid-cols-[10rem_1fr] gap-4 px-4 py-3">
            <dt class="text-muted-foreground">Hypothesis</dt>
            <dd class="text-pretty">{{ report.hypothesis }}</dd>
          </div>
          <div class="grid grid-cols-[10rem_1fr] gap-4 px-4 py-3">
            <dt class="text-muted-foreground">Suite</dt>
            <dd>
              <RouterLink
                :to="`/suites/${definition.suite.definition.id}`"
                class="font-medium hover:underline"
              >
                {{ definition.suite.definition.name }}
              </RouterLink>
              <p
                class="mt-0.5 line-clamp-3 text-pretty text-muted-foreground"
                :title="definition.suite.definition.description"
              >
                {{ definition.suite.definition.description }}
              </p>
            </dd>
          </div>
          <div class="grid grid-cols-[10rem_1fr] gap-4 px-4 py-3">
            <dt class="text-muted-foreground">Trials per task</dt>
            <dd class="tabular-nums">{{ report.experiment.trialsPerTask }}</dd>
          </div>
          <div class="grid grid-cols-[10rem_1fr] gap-4 px-4 py-3">
            <dt class="text-muted-foreground">Budget</dt>
            <dd class="tabular-nums">
              {{ usd(report.experiment.budgetUsd) }}
              <span class="text-muted-foreground"
                >· runs stop once the next ones would exceed it</span
              >
            </dd>
          </div>
        </dl>
      </div>

      <div class="space-y-3">
        <h2 class="text-base">Snapshot</h2>
        <dl class="divide-y rounded-lg border text-sm bg-card">
          <div class="px-4 py-3 text-pretty text-muted-foreground">
            Frozen when the experiment was created. Editing a task or config file later never
            changes what this experiment ran.
          </div>
          <div class="grid grid-cols-[10rem_1fr] gap-4 px-4 py-3">
            <dt class="text-muted-foreground">Hermes Agent</dt>
            <dd class="font-mono text-xs leading-5">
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
          <div class="grid grid-cols-[10rem_1fr] gap-4 px-4 py-3">
            <dt class="text-muted-foreground">Suite hash</dt>
            <dd class="font-mono text-xs leading-5">{{ hash(definition.suite.contentHash) }}</dd>
          </div>
          <div class="grid grid-cols-[10rem_1fr] gap-4 px-4 py-3">
            <dt class="text-muted-foreground">Baseline hash</dt>
            <dd class="font-mono text-xs leading-5">
              {{ hash(definition.configs.baseline.contentHash) }}
            </dd>
          </div>
          <div class="grid grid-cols-[10rem_1fr] gap-4 px-4 py-3">
            <dt class="text-muted-foreground">Candidate hash</dt>
            <dd class="font-mono text-xs leading-5">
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
                  :to="`/suites/${definition.suite.definition.id}/tasks/${taskSlug(task.id)}`"
                  class="font-medium hover:underline"
                >
                  {{ task.title }}
                </RouterLink>
                <span class="ml-2 font-mono text-xs text-muted-foreground">{{
                  taskSlug(task.id)
                }}</span>
              </TableCell>
              <TableCell class="text-muted-foreground">{{
                task.tags.join(' · ') || '—'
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
