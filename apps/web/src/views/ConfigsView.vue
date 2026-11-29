<script setup lang="ts">
import { agentDisplayName } from '@/lib/display-names';
import { ArrowRight, Bot, Plus } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { providerLabel } from '@/lib/labels';
import { isSetupExperiment, registeredStudy, sortStudy, usePaidStudy } from '@/lib/paid-study';

const { configs, experiments, paidConfigs, paidExperiments } = usePaidStudy();
const usedIn = (id: string) =>
  sortStudy(
    paidExperiments.value.filter(
      (e) => !isSetupExperiment(e) && (e.baselineConfigId === id || e.candidateConfigId === id),
    ),
  );
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Agents' }]"
    title="Agents"
    description="An agent setup tells Hermes which model, tools, skills and memory to use. This page shows setups used in paid runs."
  >
    <template #actions>
      <Button as-child
        ><RouterLink to="/configs/new"><Plus /> New agent setup</RouterLink></Button
      >
    </template>
  </PageHeader>

  <PageBody>
    <ErrorState
      v-if="configs.isError.value || experiments.isError.value"
      what="the paid agent setups"
      :error="configs.error.value ?? experiments.error.value"
      @retry="
        () => {
          configs.refetch();
          experiments.refetch();
        }
      "
    />
    <div v-else-if="configs.isPending.value || experiments.isPending.value" class="space-y-2">
      <Skeleton v-for="n in 4" :key="n" class="h-24 w-full" />
    </div>
    <Empty v-else-if="!paidConfigs.length" class="rounded-lg border border-dashed bg-card py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Bot /></EmptyMedia>
        <EmptyTitle>No paid agent setups yet</EmptyTitle>
        <EmptyDescription
          >Included setups are available in the experiment planner. They appear here after a paid
          run uses them.</EmptyDescription
        >
      </EmptyHeader>
      <Button variant="outline" as-child
        ><RouterLink to="/experiments/new">Browse setups in the planner</RouterLink></Button
      >
    </Empty>
    <section v-else aria-label="Agent setups used in paid runs">
      <ul class="divide-y rounded-xl border bg-card">
        <li
          v-for="config in paidConfigs"
          :key="config.id"
          class="grid min-w-0 items-start gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(7rem,0.65fr)] lg:gap-6"
        >
          <div class="min-w-0">
            <h2 class="text-base">
              <RouterLink
                :to="`/configs/${config.id}`"
                class="inline-flex items-center gap-2.5 break-words hover:text-primary-strong"
              >
                {{ agentDisplayName(config.id, config.name) }}
                <ArrowRight class="size-4 shrink-0" aria-hidden="true" />
              </RouterLink>
            </h2>
            <p class="mt-1 max-w-[65ch] text-pretty text-muted-foreground">
              {{ config.definition.description }}
            </p>
          </div>
          <dl class="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
            <dt class="text-muted-foreground">Model</dt>
            <dd class="min-w-0 break-words font-mono text-xs leading-5">
              {{ config.definition.model.id }}
              <span class="sr-only">{{ providerLabel[config.definition.model.provider] }}</span>
            </dd>
            <dt class="text-muted-foreground">Skill</dt>
            <dd class="min-w-0 break-words">{{ config.definition.skills.join(', ') || 'None' }}</dd>
            <dt class="text-muted-foreground">Memory</dt>
            <dd>{{ config.definition.memory === 'on' ? 'On' : 'Off' }}</dd>
          </dl>
          <div v-if="usedIn(config.id).length" class="min-w-0 space-y-2">
            <p class="text-sm text-muted-foreground">Comparisons</p>
            <div class="flex flex-wrap gap-1.5">
              <Badge
                v-for="experiment in usedIn(config.id)"
                :key="experiment.id"
                variant="outline"
                class="max-w-full whitespace-normal"
                as-child
              >
                <RouterLink
                  :to="`/experiments/${experiment.id}`"
                  :aria-label="experiment.name"
                  class="min-h-6 break-words hover:bg-primary-soft"
                >
                  {{ registeredStudy(experiment.id)?.code ?? experiment.name }}
                </RouterLink>
              </Badge>
            </div>
          </div>
        </li>
      </ul>
    </section>
    <p
      v-if="!configs.isPending.value && !configs.isError.value && !experiments.isError.value"
      class="text-muted-foreground"
    >
      Newly saved setups are available when you
      <RouterLink to="/experiments/new" class="font-medium text-primary-strong hover:underline">
        plan an experiment</RouterLink
      >.
    </p>
  </PageBody>
</template>
