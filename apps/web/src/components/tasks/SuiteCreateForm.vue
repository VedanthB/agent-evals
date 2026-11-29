<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue';
import { ChevronDown, FolderPlus } from '@lucide/vue';
import {
  CreateSuiteSchema,
  HERMES_MEMORY_CHARACTER_LIMIT,
  HERMES_MEMORY_ENTRY_DELIMITER,
  type SuiteRow,
} from '@agent-evals/contracts';
import FormField from '@/components/common/FormField.vue';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/api';
import { useCreateSuite } from '@/lib/queries';
import { slugify } from '@/lib/slug';

defineProps<{ continueToTask?: boolean }>();
const emit = defineEmits<{ created: [suite: SuiteRow, addTask: boolean]; cancel: [] }>();
const fieldId = useId();
const name = ref('');
const id = ref('');
const description = ref('');
const memoryText = ref('');
const form = ref<HTMLFormElement>();
const idWasEdited = ref(false);
const settingsOpen = ref(false);
const errors = ref<Record<string, string>>({});
const save = useCreateSuite();

watch(name, (value) => {
  if (!idWasEdited.value) id.value = slugify(value).slice(0, 64).replace(/-$/, '');
});

const memory = computed(() =>
  memoryText.value
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .filter(Boolean),
);
const memoryCharacters = computed(() => memory.value.join(HERMES_MEMORY_ENTRY_DELIMITER).length);
const memoryHint = computed(
  () =>
    `Enter one fact per line. ${memoryCharacters.value.toLocaleString()} / ${HERMES_MEMORY_CHARACTER_LIMIT.toLocaleString()} characters including separators.`,
);

async function focusError() {
  if (errors.value.id || errors.value.memory) settingsOpen.value = true;
  await nextTick();
  form.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
}

async function submit(addTask: boolean) {
  if (save.isPending.value) return;
  errors.value = {};
  const result = CreateSuiteSchema.safeParse({
    id: id.value.trim(),
    name: name.value,
    description: description.value,
    memory: memory.value,
  });

  if (!result.success) {
    for (const error of result.error.issues) {
      const field = error.path[0]?.toString() ?? 'form';
      errors.value[field] ??= error.message;
    }
    await focusError();
    return;
  }

  try {
    emit('created', await save.mutateAsync(result.data), addTask);
  } catch (error) {
    if (error instanceof ApiError && error.status === 409)
      errors.value.id = 'A suite already uses this ID. Choose another.';
    else if (error instanceof ApiError && error.errors.length) {
      for (const issue of error.errors) {
        const field = issue.path?.split('.')[0] ?? 'form';
        errors.value[field] ??= issue.message;
      }
    } else
      errors.value.form = error instanceof Error ? error.message : 'Could not create the suite.';
    await focusError();
  }
}
</script>

<template>
  <form ref="form" class="min-w-0 space-y-5" novalidate @submit.prevent="submit(!!continueToTask)">
    <FormField
      v-slot="{ descriptionId }"
      :for="`${fieldId}-name`"
      label="Suite name"
      :error="errors.name"
    >
      <Input
        :aria-describedby="descriptionId"
        :id="`${fieldId}-name`"
        v-model="name"
        name="suite-name"
        maxlength="120"
        placeholder="e.g. Lead follow-up quality"
        :aria-invalid="!!errors.name || undefined"
      />
    </FormField>

    <FormField
      v-slot="{ descriptionId }"
      :for="`${fieldId}-description`"
      label="What does this suite test?"
      hint="Describe what the tasks have in common or the behavior you want to compare."
      :error="errors.description"
    >
      <Textarea
        :aria-describedby="descriptionId"
        :id="`${fieldId}-description`"
        v-model="description"
        name="suite-description"
        maxlength="2000"
        rows="3"
        placeholder="Compare how accurately agents apply follow-up rules to an inbound lead list."
        :aria-invalid="!!errors.description || undefined"
      />
    </FormField>

    <Collapsible v-model:open="settingsOpen" class="rounded-lg border bg-subtle">
      <CollapsibleTrigger
        class="group flex w-full items-center justify-between gap-3 px-3 py-3 text-left sm:px-4"
      >
        <span class="flex items-center gap-2 text-sm font-medium">
          Suite ID and starting memory
        </span>
        <ChevronDown
          class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180"
          aria-hidden="true"
        />
      </CollapsibleTrigger>
      <CollapsibleContent
        force-mount
        class="space-y-4 border-t px-3 py-4 data-[state=closed]:hidden sm:px-4"
      >
        <FormField
          v-slot="{ descriptionId }"
          :for="`${fieldId}-id`"
          label="Suite ID"
          hint="Generated from the name and used in links and task IDs."
          :error="errors.id"
        >
          <Input
            :aria-describedby="descriptionId"
            :id="`${fieldId}-id`"
            v-model="id"
            name="suite-id"
            maxlength="64"
            class="font-mono text-sm"
            :aria-invalid="!!errors.id || undefined"
            @input="idWasEdited = true"
          />
        </FormField>
        <FormField
          v-slot="{ descriptionId }"
          :for="`${fieldId}-memory`"
          label="Starting memory (optional)"
          :hint="`Hermes loads these facts for memory-enabled setups. ${memoryHint}`"
          :error="errors.memory"
        >
          <Textarea
            :aria-describedby="descriptionId"
            :id="`${fieldId}-memory`"
            v-model="memoryText"
            name="suite-memory"
            rows="4"
            placeholder="The studio is open Tuesday through Saturday.&#10;New inquiries receive a reply within one business day."
            :aria-invalid="!!errors.memory || undefined"
          />
        </FormField>
      </CollapsibleContent>
    </Collapsible>

    <p v-if="errors.form" role="alert" class="text-sm text-danger-foreground">{{ errors.form }}</p>

    <div class="flex flex-wrap items-center gap-2 border-t pt-4">
      <Button type="submit" :disabled="save.isPending.value">
        <FolderPlus aria-hidden="true" />
        {{
          save.isPending.value
            ? 'Creating…'
            : continueToTask
              ? 'Create suite and add task'
              : 'Create suite'
        }}
      </Button>
      <Button
        v-if="continueToTask"
        type="button"
        variant="outline"
        :disabled="save.isPending.value"
        @click="submit(false)"
      >
        Create empty suite
      </Button>
      <Button type="button" variant="ghost" :disabled="save.isPending.value" @click="emit('cancel')"
        >Cancel</Button
      >
    </div>
  </form>
</template>
