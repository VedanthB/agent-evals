<script setup lang="ts">
import { agentDisplayName } from '@/lib/display-names';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import type { AgentConfigDefinition } from '@agent-evals/contracts';
import ErrorState from '@/components/common/ErrorState.vue';
import ConfigForm from '@/components/configs/ConfigForm.vue';
import ConfigDiff from '@/components/experiments/ConfigDiff.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api';
import { useConfigs, useCreateConfig, useModels, useRuntime, useSkills } from '@/lib/queries';
import { SLUG_PATTERN } from '@/lib/slug';

const route = useRoute();
const router = useRouter();
const configs = useConfigs();
const models = useModels();
const skills = useSkills();
const runtime = useRuntime();
const create = useCreateConfig();

const source = computed(() =>
  configs.data.value?.find(
    (config) => config.id === route.query.from && config.definition.model.provider !== 'mock',
  ),
);

const blank = (): AgentConfigDefinition => ({
  id: '',
  name: '',
  description: '',
  model: { provider: 'anthropic', id: '', reasoning: { enabled: false } },
  toolsets: ['file', 'skills', 'terminal', 'todo'],
  skills: [],
  memory: 'off',
  maxTurns: 20,
});

const config = ref<AgentConfigDefinition | null>(null);
const errors = ref<Record<string, string>>({});

// Start from the config being duplicated, or from a blank one, once the catalog has loaded.
watch(
  () => configs.data.value,
  (list) => {
    if (!list || config.value) return;
    if (source.value) {
      // A deep copy that drops Vue's reactive proxies (structuredClone can't clone them).
      const copy = JSON.parse(JSON.stringify(source.value.definition)) as AgentConfigDefinition;
      config.value = {
        ...copy,
        id: `${copy.id}-copy`,
        name: `${agentDisplayName(copy.id, copy.name)} (copy)`,
      };
    } else {
      config.value = blank();
    }
  },
  { immediate: true },
);

/** Toolsets Hermes reports, or the ones existing configs use when Hermes isn't available here. */
const toolsets = computed(() => {
  const fromRuntime = runtime.data.value?.toolsets ? Object.keys(runtime.data.value.toolsets) : [];
  const fromConfigs = configs.data.value?.flatMap((c) => c.definition.toolsets) ?? [];
  return [...new Set([...fromRuntime, ...fromConfigs])].sort();
});

const takenIds = computed(() => configs.data.value?.map((c) => c.id) ?? []);

function validate(value: AgentConfigDefinition): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!value.name.trim()) problems.name = 'Give the config a name.';
  if (!SLUG_PATTERN.test(value.id))
    problems.id = 'Use lower-case letters, numbers and single hyphens.';
  if (!value.model.id) problems['model.id'] = 'Choose a model.';
  if (value.toolsets.length === 0) problems.toolsets = 'Choose at least one toolset.';
  if (!Number.isInteger(value.maxTurns) || value.maxTurns < 1 || value.maxTurns > 100)
    problems.maxTurns = 'Use a whole number from 1 to 100.';
  return problems;
}

function submit() {
  if (!config.value) return;
  errors.value = validate(config.value);
  if (takenIds.value.includes(config.value.id))
    errors.value.id = 'A config with this ID already exists.';
  if (Object.keys(errors.value).length) return;
  create.mutate(config.value, {
    onSuccess: (created) => {
      toast.success(`Created ${created.name}`);
      void router.push({
        path: `/configs/${created.id}`,
        query: source.value ? { from: source.value.id } : {},
      });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.errors.length) {
        errors.value = Object.fromEntries(error.errors.map((e) => [e.path ?? 'form', e.message]));
      }
      toast.error(error instanceof Error ? error.message : 'Could not create the config.');
    },
  });
}
</script>

<template>
  <PageHeader
    :crumbs="[
      { label: 'Agents', to: '/configs' },
      {
        label: source ? `Duplicate ${agentDisplayName(source.id, source.name)}` : 'New agent setup',
      },
    ]"
    :title="source ? `Duplicate ${agentDisplayName(source.id, source.name)}` : 'New agent setup'"
    description="Choose how Hermes should run a task. Saving the setup lets you select it when you plan an experiment."
  />

  <PageBody>
    <ErrorState
      v-if="configs.isError.value"
      what="agent setups"
      :error="configs.error.value"
      @retry="configs.refetch()"
    />
    <ErrorState
      v-else-if="models.isError.value"
      what="models"
      :error="models.error.value"
      @retry="models.refetch()"
    />
    <ErrorState
      v-else-if="skills.isError.value"
      what="skills"
      :error="skills.error.value"
      @retry="skills.refetch()"
    />
    <div v-else-if="!config || models.isPending.value || skills.isPending.value" class="grid gap-4">
      <Skeleton class="h-10 w-full max-w-96" />
      <Skeleton class="h-64 w-full max-w-3xl" />
    </div>
    <form
      v-else
      class="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,0.42fr)]"
      novalidate
      @submit.prevent="submit"
    >
      <div class="min-w-0 space-y-8 rounded-lg border bg-card p-4 sm:p-6">
        <ConfigForm
          v-model="config"
          :models="models.data.value?.filter((model) => model.provider !== 'mock') ?? []"
          :skills="skills.data.value ?? []"
          :toolsets="toolsets"
          :errors="errors"
          :taken-ids="takenIds"
        />
        <div class="flex items-center gap-3 border-t pt-6">
          <Button type="submit" :disabled="create.isPending.value">
            {{ create.isPending.value ? 'Saving…' : 'Save agent setup' }}
          </Button>
          <Button variant="ghost" as-child><RouterLink to="/configs">Cancel</RouterLink></Button>
          <p v-if="errors.form" class="text-sm text-danger-foreground">{{ errors.form }}</p>
        </div>
      </div>

      <aside class="space-y-4 rounded-lg border p-5 text-sm lg:sticky lg:top-20 bg-card">
        <template v-if="source">
          <h2 class="text-sm">Changes from {{ agentDisplayName(source.id, source.name) }}</h2>
          <ConfigDiff
            :baseline="source.definition"
            :candidate="config"
            empty-text="Nothing differs yet. Change one setting to make a variant worth comparing."
          />
          <p class="text-xs text-pretty text-muted-foreground">
            Compare the two in an experiment to measure what this change does.
          </p>
        </template>
        <template v-else>
          <h2 class="text-sm">Change one thing at a time</h2>
          <p class="text-pretty text-muted-foreground">
            An experiment can only attribute a difference to what changed between its two configs.
            The quickest way to a clean comparison is to duplicate an existing config and change a
            single setting.
          </p>
          <Button variant="outline" size="sm" as-child
            ><RouterLink to="/configs">Pick a setup to duplicate</RouterLink></Button
          >
        </template>
      </aside>
    </form>
  </PageBody>
</template>
