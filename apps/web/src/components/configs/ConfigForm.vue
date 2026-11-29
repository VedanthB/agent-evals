<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ChevronDown } from '@lucide/vue';
import type {
  AgentConfigDefinition,
  HealthInfo,
  ModelInfo,
  SkillRow,
} from '@agent-evals/contracts';
import FormField from '@/components/common/FormField.vue';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { slugify } from '@/lib/slug';
import ModelPicker from './ModelPicker.vue';

/** Every field of an agent config. The parent owns submission and the server's errors. */
const props = defineProps<{
  models: ModelInfo[];
  skills: SkillRow[];
  toolsets: string[];
  errors: Record<string, string>;
  providerKeys?: HealthInfo['providers'];
  /** Ids already taken, to warn before the server refuses. */
  takenIds: string[];
}>();
const config = defineModel<AgentConfigDefinition>({ required: true });

// The id follows the name until someone edits it by hand.
const idTouched = ref(false);
watch(
  () => config.value.name,
  (name) => {
    if (!idTouched.value) config.value.id = slugify(name);
  },
);

const provider = computed(() =>
  config.value.model.provider === 'openrouter' ? 'openrouter' : 'anthropic',
);
const providerName = computed(() => (provider.value === 'anthropic' ? 'Anthropic' : 'OpenRouter'));
const modelOptions = computed(() =>
  props.models.filter((model) => model.provider === provider.value && model.supportsTools),
);
const keyName = computed(() =>
  provider.value === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENROUTER_API_KEY',
);

function chooseProvider(value: unknown) {
  if (value !== 'anthropic' && value !== 'openrouter') return;
  if (value === provider.value) return;
  config.value.model = {
    provider: value,
    id: '',
    reasoning: config.value.model.reasoning,
  };
}

const reasoningEffort = computed({
  get: () => config.value.model.reasoning.effort ?? 'medium',
  set: (value: 'low' | 'medium' | 'high') => (config.value.model.reasoning.effort = value),
});

function toggle(list: string[], value: string, on: boolean) {
  const next = new Set(list);
  if (on) next.add(value);
  else next.delete(value);
  return [...next].sort();
}

const idTaken = computed(() => props.takenIds.includes(config.value.id));
</script>

<template>
  <div class="divide-y [&>section]:p-4 sm:[&>section]:p-6">
    <section class="space-y-5" aria-labelledby="model-heading">
      <div>
        <h2 id="model-heading" class="text-base">Model</h2>
        <p class="mt-1 text-sm text-muted-foreground">
          Choose a provider and a model that can use Hermes tools.
        </p>
      </div>
      <div class="grid items-start gap-5 sm:grid-cols-[minmax(8rem,0.55fr)_minmax(0,1fr)]">
        <FormField label="Provider" for="config-provider" :error="errors['model.provider']">
          <Select :model-value="provider" @update:model-value="chooseProvider">
            <SelectTrigger id="config-provider" class="h-9 w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="anthropic">Anthropic</SelectItem>
              <SelectItem value="openrouter">OpenRouter</SelectItem>
            </SelectContent>
          </Select>
        </FormField>
        <FormField label="Model" for="config-model" :error="errors['model.id']">
          <ModelPicker
            id="config-model"
            v-model="config.model.id"
            :models="modelOptions"
            :invalid="!!errors['model.id']"
          />
        </FormField>
      </div>
      <div
        v-if="providerKeys"
        class="rounded-md bg-subtle px-3.5 py-2.5 text-xs text-muted-foreground"
        role="status"
      >
        <template v-if="providerKeys[provider]">{{ providerName }} API key configured.</template>
        <template v-else>
          You can save this setup now. Add <code>{{ keyName }}</code> to <code>.env</code> before
          running a paid experiment.
        </template>
      </div>
      <div class="grid items-start gap-4 sm:grid-cols-2">
        <div class="flex items-center justify-between gap-4 rounded-lg border px-4 py-3">
          <Label for="config-reasoning" class="flex-col items-start gap-0.5">
            <span>Extended reasoning</span>
            <span class="text-xs font-normal text-muted-foreground">
              Used where the model supports it.
            </span>
          </Label>
          <Switch id="config-reasoning" v-model="config.model.reasoning.enabled" />
        </div>
        <FormField v-if="config.model.reasoning.enabled" label="Effort" for="config-effort">
          <Select v-model="reasoningEffort">
            <SelectTrigger id="config-effort" class="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="low">Low</SelectItem>
              <SelectItem value="medium">Medium</SelectItem>
              <SelectItem value="high">High</SelectItem>
            </SelectContent>
          </Select>
        </FormField>
      </div>
    </section>

    <section class="space-y-5" aria-labelledby="identity-heading">
      <div>
        <h2 id="identity-heading" class="text-base">Setup details</h2>
        <p class="mt-1 text-sm text-muted-foreground">
          This name appears in experiment plans and reports.
        </p>
      </div>
      <div class="grid gap-5 md:grid-cols-2">
        <FormField label="Name" for="config-name" :error="errors.name">
          <Input
            id="config-name"
            v-model="config.name"
            placeholder="Haiku + playbook, low effort"
            :aria-invalid="!!errors.name || undefined"
          />
        </FormField>
        <FormField
          label="ID"
          for="config-id"
          :error="errors.id ?? (idTaken ? 'A setup with this ID already exists.' : undefined)"
          hint="Lower-case words joined by hyphens. Fixed once created."
        >
          <Input
            id="config-id"
            v-model="config.id"
            class="font-mono text-[13px]"
            :aria-invalid="!!errors.id || idTaken || undefined"
            @input="idTouched = true"
          />
        </FormField>
      </div>
      <FormField label="Description" for="config-description" optional :error="errors.description">
        <Textarea
          id="config-description"
          v-model="config.description"
          rows="2"
          placeholder="When would you use this setup?"
        />
      </FormField>
    </section>

    <section class="space-y-5" aria-labelledby="abilities-heading">
      <div>
        <h2 id="abilities-heading" class="text-base">Tools, skills and memory</h2>
        <p class="mt-1 text-sm text-muted-foreground">
          Choose the tools and instructions Hermes can use during each trial.
        </p>
      </div>

      <details :open="!!errors.toolsets" class="group rounded-lg border">
        <summary
          class="flex cursor-pointer list-none items-center justify-between gap-3 rounded-md px-3.5 py-3 text-sm [&::-webkit-details-marker]:hidden"
        >
          <span>
            <span class="block font-medium">Toolsets</span>
            <span class="block text-xs text-muted-foreground">
              {{
                config.toolsets.length ? config.toolsets.join(', ') : 'Choose at least one toolset'
              }}
            </span>
          </span>
          <ChevronDown
            class="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <fieldset class="space-y-3 border-t px-3.5 py-3">
          <legend class="sr-only">Available toolsets</legend>
          <p v-if="errors.toolsets" class="text-sm text-danger-foreground" role="alert">
            {{ errors.toolsets }}
          </p>
          <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <Label
              v-for="toolset in toolsets"
              :key="toolset"
              class="flex items-center gap-2.5 rounded-md border px-3 py-2.5 font-normal has-data-checked:border-primary/50 has-data-checked:bg-primary-soft/40"
            >
              <Checkbox
                :model-value="config.toolsets.includes(toolset)"
                @update:model-value="
                  (on) => (config.toolsets = toggle(config.toolsets, toolset, on === true))
                "
              />
              <span class="font-mono text-[13px]">{{ toolset }}</span>
            </Label>
          </div>
        </fieldset>
      </details>

      <fieldset class="space-y-3">
        <legend class="text-sm font-medium">Skills</legend>
        <p v-if="errors.skills" class="text-sm text-danger-foreground" role="alert">
          {{ errors.skills }}
        </p>
        <p v-if="skills.length === 0" class="text-sm text-muted-foreground">
          No skills in the library yet.
        </p>
        <Label
          v-for="skill in skills"
          :key="skill.id"
          class="flex items-start gap-3 rounded-md border px-3 py-3 font-normal has-data-checked:border-primary/50 has-data-checked:bg-primary-soft/40"
        >
          <Checkbox
            class="mt-0.5"
            :model-value="config.skills.includes(skill.id)"
            @update:model-value="
              (on) => (config.skills = toggle(config.skills, skill.id, on === true))
            "
          />
          <span class="min-w-0 space-y-0.5">
            <span class="block font-mono text-[13px] font-medium">{{ skill.id }}</span>
            <span class="block text-sm leading-snug text-pretty text-muted-foreground">{{
              skill.description
            }}</span>
          </span>
        </Label>
      </fieldset>

      <div class="grid gap-5 md:grid-cols-2">
        <div class="flex items-center justify-between gap-4 rounded-lg border px-4 py-3 bg-card">
          <Label for="config-memory" class="flex-col items-start gap-0.5">
            <span>Memory</span>
            <span class="text-xs font-normal text-pretty text-muted-foreground"
              >Give Hermes the suite’s saved facts at the start of each trial.</span
            >
          </Label>
          <Switch
            id="config-memory"
            :model-value="config.memory === 'on'"
            @update:model-value="(on: boolean) => (config.memory = on ? 'on' : 'off')"
          />
        </div>
        <FormField
          label="Max turns"
          for="config-turns"
          :error="errors.maxTurns"
          hint="Model calls allowed per run (1–100)."
        >
          <Input
            id="config-turns"
            v-model.number="config.maxTurns"
            type="number"
            min="1"
            max="100"
            class="w-32 tabular-nums"
          />
        </FormField>
      </div>
    </section>
  </div>
</template>
