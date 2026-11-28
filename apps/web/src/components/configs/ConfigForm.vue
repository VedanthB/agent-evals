<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { AgentConfigDefinition, ModelInfo, SkillRow } from '@agent-evals/contracts';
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

const provider = computed(
  () =>
    props.models.find((m) => m.id === config.value.model.id)?.provider ??
    config.value.model.provider,
);
watch(provider, (value) => {
  config.value.model.provider = value;
  if (value === 'mock' && config.value.model.mockErrorRate === undefined)
    config.value.model.mockErrorRate = 0.05;
  if (value !== 'mock') delete config.value.model.mockErrorRate;
  // Upstream pinning is an OpenRouter setting; the API refuses it on any other provider.
  if (value !== 'openrouter') delete config.value.model.routing;
});

const errorRatePercent = computed({
  get: () => Math.round((config.value.model.mockErrorRate ?? 0) * 100),
  set: (value: number) =>
    (config.value.model.mockErrorRate = Math.min(100, Math.max(0, value)) / 100),
});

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
  <div class="space-y-10">
    <section class="space-y-5" aria-labelledby="identity-heading">
      <div>
        <h2 id="identity-heading" class="text-base">Identity</h2>
        <p class="mt-1 text-sm text-muted-foreground">
          How the config appears in experiments and reports.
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
          :error="errors.id ?? (idTaken ? 'A config with this ID already exists.' : undefined)"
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
          placeholder="What this config is for and how it differs from others."
        />
      </FormField>
    </section>

    <section class="space-y-5" aria-labelledby="model-heading">
      <div>
        <h2 id="model-heading" class="text-base">Model</h2>
        <p class="mt-1 text-sm text-muted-foreground">
          Models without tool calling are hidden: agents need tools.
        </p>
      </div>
      <FormField label="Model" for="config-model" :error="errors['model.id']">
        <ModelPicker
          id="config-model"
          v-model="config.model.id"
          :models="models"
          :invalid="!!errors['model.id']"
        />
      </FormField>
      <div class="grid gap-5 md:grid-cols-2">
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-4 rounded-lg border px-4 py-3 bg-card">
            <Label for="config-reasoning" class="flex-col items-start gap-0.5">
              <span>Reasoning</span>
              <span class="text-xs font-normal text-muted-foreground"
                >Extended thinking, where the model supports it.</span
              >
            </Label>
            <Switch id="config-reasoning" v-model="config.model.reasoning.enabled" />
          </div>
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
        <FormField
          v-if="provider === 'mock'"
          label="Mock error rate"
          for="config-error-rate"
          hint="Share of runs in which the scripted agent skips a solution file. Use it to see how the report reads a real difference."
        >
          <div class="relative">
            <Input
              id="config-error-rate"
              v-model.number="errorRatePercent"
              type="number"
              min="0"
              max="100"
              class="pr-8 tabular-nums"
            />
            <span
              class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground"
              >%</span
            >
          </div>
        </FormField>
      </div>
    </section>

    <section class="space-y-5" aria-labelledby="abilities-heading">
      <div>
        <h2 id="abilities-heading" class="text-base">Tools, skills and memory</h2>
        <p class="mt-1 text-sm text-muted-foreground">
          What Hermes gives the agent before the task starts.
        </p>
      </div>

      <fieldset class="space-y-3">
        <legend class="text-sm font-medium">Toolsets</legend>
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
              >Load the suite’s scenario memory into Hermes before each run.</span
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
