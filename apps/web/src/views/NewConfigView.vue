<script setup lang="ts">
import { agentDisplayName } from '@/lib/display-names';
import { computed, nextTick, ref, watch } from 'vue';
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
import {
  useConfigs,
  useCreateConfig,
  useHealth,
  useModels,
  useRuntime,
  useSkills,
} from '@/lib/queries';
import { SLUG_PATTERN } from '@/lib/slug';

const route = useRoute();
const router = useRouter();
const configs = useConfigs();
const models = useModels();
const skills = useSkills();
const runtime = useRuntime();
const health = useHealth();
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
const form = ref<HTMLFormElement>();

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
  if (!value.name.trim()) problems.name = 'Give the setup a name.';
  if (!SLUG_PATTERN.test(value.id))
    problems.id = 'Use lower-case letters, numbers and single hyphens.';
  if (!value.model.id) problems['model.id'] = 'Choose a model.';
  if (value.toolsets.length === 0) problems.toolsets = 'Choose at least one toolset.';
  if (!Number.isInteger(value.maxTurns) || value.maxTurns < 1 || value.maxTurns > 100)
    problems.maxTurns = 'Use a whole number from 1 to 100.';
  return problems;
}

async function submit() {
  if (!config.value || create.isPending.value) return;
  errors.value = validate(config.value);
  if (takenIds.value.includes(config.value.id))
    errors.value.id = 'A setup with this ID already exists.';
  if (Object.keys(errors.value).length) {
    await nextTick();
    form.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    return;
  }
  create.mutate(
    { ...config.value, name: config.value.name.trim() },
    {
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
        toast.error(error instanceof Error ? error.message : 'Could not save the agent setup.');
      },
    },
  );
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
    description="Choose what Hermes should use during a trial. Save this setup to select it as the baseline or candidate in an experiment."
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
    <form v-else ref="form" class="w-full max-w-4xl space-y-4" novalidate @submit.prevent="submit">
      <div class="min-w-0 rounded-xl border bg-card">
        <ConfigForm
          v-model="config"
          :models="models.data.value ?? []"
          :provider-keys="health.data.value?.providers"
          :skills="skills.data.value ?? []"
          :toolsets="toolsets"
          :errors="errors"
          :taken-ids="takenIds"
        />
        <section
          v-if="source"
          aria-labelledby="setup-changes"
          class="space-y-3 border-t p-4 sm:p-6"
        >
          <div>
            <h2 id="setup-changes" class="text-base">
              Changes from {{ agentDisplayName(source.id, source.name) }}
            </h2>
            <p class="mt-1 text-sm text-muted-foreground">
              Change one setting to measure its effect in a paired experiment.
            </p>
          </div>
          <ConfigDiff
            :baseline="source.definition"
            :candidate="config"
            empty-text="No settings changed yet."
          />
        </section>
        <div class="flex flex-wrap items-center gap-3 border-t p-4 sm:p-6">
          <Button type="submit" :disabled="create.isPending.value">
            {{ create.isPending.value ? 'Saving…' : 'Save agent setup' }}
          </Button>
          <Button variant="ghost" as-child><RouterLink to="/configs">Cancel</RouterLink></Button>
          <p v-if="errors.form" class="w-full text-sm text-danger-foreground" role="alert">
            {{ errors.form }}
          </p>
        </div>
      </div>
    </form>
  </PageBody>
</template>
