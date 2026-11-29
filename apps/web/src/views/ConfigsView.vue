<script setup lang="ts">
import { computed } from 'vue';
import { Bot, Plus } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import AgentSetupList from '@/components/configs/AgentSetupList.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { useConfigs } from '@/lib/queries';

const configs = useConfigs();
const usable = computed(() =>
  (configs.data.value ?? []).filter((config) => config.definition.model.provider !== 'mock'),
);
const included = computed(() => usable.value.filter((config) => config.source === 'file'));
const saved = computed(() =>
  usable.value
    .filter((config) => config.source === 'ui')
    .sort((a, b) => a.name.localeCompare(b.name)),
);
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Agents' }]"
    title="Agents"
    description="Agent setups are reusable settings for Hermes. Choose a model, tools, skills and memory, and Hermes uses them to run each trial."
  >
    <template #actions>
      <Button as-child>
        <RouterLink :to="{ name: 'config-new' }"><Plus /> New agent setup</RouterLink>
      </Button>
    </template>
  </PageHeader>

  <PageBody>
    <ErrorState
      v-if="configs.isError.value"
      what="agent setups"
      :error="configs.error.value"
      @retry="configs.refetch()"
    />
    <div v-else-if="configs.isPending.value" class="space-y-2">
      <Skeleton v-for="n in 4" :key="n" class="h-24 w-full" />
    </div>
    <Empty v-else-if="!usable.length" class="rounded-xl border border-dashed bg-card py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Bot /></EmptyMedia>
        <EmptyTitle>No agent setups yet</EmptyTitle>
        <EmptyDescription>
          Choose a model and save a setup to use it in an experiment.
        </EmptyDescription>
      </EmptyHeader>
      <Button as-child>
        <RouterLink :to="{ name: 'config-new' }"><Plus /> Create your first setup</RouterLink>
      </Button>
    </Empty>
    <template v-else>
      <section v-if="included.length" aria-labelledby="included-setups" class="space-y-3">
        <h2 id="included-setups" class="text-base">Included setups</h2>
        <AgentSetupList :configs="included" />
      </section>
      <section v-if="saved.length" aria-labelledby="saved-setups" class="space-y-3">
        <h2 id="saved-setups" class="text-base">Saved setups</h2>
        <AgentSetupList :configs="saved" />
      </section>
    </template>
  </PageBody>
</template>
