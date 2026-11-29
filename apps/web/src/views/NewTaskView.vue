<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import { FilePlus2, Plus, X } from '@lucide/vue';
import {
  CreateTaskSchema,
  TASK_TEXT_LIMIT,
  type FileMap,
  type SuiteRow,
} from '@agent-evals/contracts';
import ErrorState from '@/components/common/ErrorState.vue';
import FormField from '@/components/common/FormField.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import SuiteCreateForm from '@/components/tasks/SuiteCreateForm.vue';
import TaskFilePreview from '@/components/tasks/TaskFilePreview.vue';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/api';
import { suiteDisplayName } from '@/lib/display-names';
import { taskPath } from '@/lib/paths';
import { useCreateTask, useSuites } from '@/lib/queries';
import { slugify } from '@/lib/slug';

const route = useRoute();
const router = useRouter();
const suites = useSuites();
const save = useCreateTask();
const createSuiteOpen = ref(false);

const suiteId = ref(typeof route.query.suite === 'string' ? route.query.suite : '');
function selectCreatedSuite(suite: SuiteRow) {
  suiteId.value = suite.id;
  delete errors.value.suiteId;
  createSuiteOpen.value = false;
  toast.success('Suite created and selected');
}

const title = ref('');
const taskId = ref('');
const prompt = ref('');
const includeInput = ref(false);
const inputName = ref('');
const inputContent = ref('');
const checkType = ref<'answer' | 'file-text'>('answer');
const outputPath = ref('');
const expected = ref('');
const errors = ref<Record<string, string>>({});
const uploadError = ref('');
const form = ref<HTMLFormElement>();
const customId = ref(false);
const idOpen = ref(false);
const cancelTo = computed(() =>
  typeof route.query.suite === 'string' ? `/suites/${route.query.suite}` : '/suites',
);

watch(title, (value) => {
  if (!customId.value) taskId.value = slugify(value).replace(/-$/, '');
});

const previewFiles = computed<FileMap>(() =>
  includeInput.value && inputName.value.trim() && inputContent.value
    ? { [inputName.value.trim()]: { encoding: 'utf8', content: inputContent.value } }
    : {},
);

async function readAttachment(event: Event) {
  const field = event.target;
  if (!(field instanceof HTMLInputElement)) return;
  const file = field.files?.[0];
  field.value = '';
  if (!file) return;
  uploadError.value = '';
  if (file.size > TASK_TEXT_LIMIT * 4) {
    uploadError.value = 'Choose a smaller text file or paste a short sample.';
    return;
  }
  try {
    const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      await file.arrayBuffer(),
    );
    if (content.includes('\0') || content.length > TASK_TEXT_LIMIT) {
      uploadError.value = 'Choose a UTF-8 text file with at most 12,000 characters.';
      return;
    }
    inputName.value = file.name;
    inputContent.value = content;
  } catch {
    uploadError.value = 'This file is not valid UTF-8 text.';
  }
}

async function focusError() {
  if (errors.value.id) idOpen.value = true;
  await nextTick();
  form.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
}

async function submit() {
  if (save.isPending.value) return;
  const parsed = CreateTaskSchema.safeParse({
    suiteId: suiteId.value,
    id: taskId.value.trim(),
    title: title.value,
    prompt: prompt.value,
    ...(includeInput.value
      ? { input: { name: inputName.value.trim(), content: inputContent.value } }
      : {}),
    check:
      checkType.value === 'answer'
        ? { type: 'answer', expected: expected.value }
        : { type: 'file-text', path: outputPath.value.trim(), expected: expected.value },
  });
  errors.value = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'form';
      errors.value[key] ??= issue.message;
    }
    await focusError();
    return;
  }

  try {
    const saved = await save.mutateAsync(parsed.data);
    toast.success('Task added to the catalog');
    await router.push(taskPath(saved.id));
  } catch (error) {
    if (error instanceof ApiError && error.status === 409)
      errors.value.id = 'This task ID is already used in the selected suite.';
    else if (error instanceof ApiError && error.errors.length) {
      for (const issue of error.errors) errors.value[issue.path ?? 'form'] = issue.message;
    } else {
      errors.value.form = error instanceof Error ? error.message : 'The task could not be saved.';
    }
    await focusError();
  }
}
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Tasks', to: '/suites' }, { label: 'Add task' }]"
    title="Add task"
    description="Write a prompt, provide any starting file, and define one check for a passing result."
  />
  <PageBody>
    <Dialog v-model:open="createSuiteOpen">
      <ErrorState
        v-if="suites.isError.value"
        what="task suites"
        :error="suites.error.value"
        @retry="suites.refetch()"
      />
      <form
        v-else
        ref="form"
        novalidate
        class="w-full divide-y overflow-hidden rounded-xl border bg-card"
        @submit.prevent="submit"
      >
        <section class="space-y-5 p-4 sm:p-6" aria-labelledby="instructions">
          <div class="space-y-1">
            <h2 id="instructions" class="text-base">Task and instructions</h2>
            <p class="text-sm text-muted-foreground">
              Write the job Hermes should do. Both setups get these same instructions.
            </p>
          </div>
          <div class="grid gap-x-6 gap-y-5 lg:grid-cols-2">
            <div class="min-w-0 space-y-3">
              <FormField
                v-slot="{ descriptionId }"
                for="task-suite"
                label="Suite"
                :error="errors.suiteId"
              >
                <Select v-model="suiteId">
                  <SelectTrigger
                    :aria-describedby="descriptionId"
                    id="task-suite"
                    class="w-full"
                    :aria-invalid="!!errors.suiteId || undefined"
                  >
                    <SelectValue placeholder="Choose a suite" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem
                      v-for="suite in suites.data.value ?? []"
                      :key="suite.id"
                      :value="suite.id"
                    >
                      {{ suiteDisplayName(suite.id, suite.name) }}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <DialogTrigger as-child>
                <Button type="button" size="sm" variant="outline">
                  <Plus aria-hidden="true" /> Create suite
                </Button>
              </DialogTrigger>
            </div>
            <div class="min-w-0 space-y-3">
              <FormField
                v-slot="{ descriptionId }"
                for="task-title"
                label="Task name"
                :error="errors.title"
              >
                <Input
                  :aria-describedby="descriptionId"
                  id="task-title"
                  v-model="title"
                  :maxlength="120"
                  placeholder="Summarise lead sources"
                  :aria-invalid="!!errors.title || undefined"
                />
              </FormField>
              <details :open="idOpen" @toggle="idOpen = ($event.target as HTMLDetailsElement).open">
                <summary
                  class="w-fit cursor-pointer rounded-sm text-sm font-medium text-muted-foreground hover:text-foreground"
                >
                  Task ID
                </summary>
                <div class="pt-3">
                  <FormField
                    v-slot="{ descriptionId }"
                    for="task-id"
                    label="Task ID"
                    :error="errors.id"
                    hint="A short identifier unique within this suite."
                  >
                    <Input
                      :aria-describedby="descriptionId"
                      id="task-id"
                      v-model="taskId"
                      :maxlength="64"
                      class="font-mono"
                      :aria-invalid="!!errors.id || undefined"
                      @input="customId = true"
                    />
                  </FormField>
                </div>
              </details>
            </div>
          </div>
          <FormField
            v-slot="{ descriptionId }"
            for="task-prompt"
            label="Prompt"
            :error="errors.prompt"
          >
            <Textarea
              :aria-describedby="descriptionId"
              id="task-prompt"
              v-model="prompt"
              :maxlength="TASK_TEXT_LIMIT"
              :aria-invalid="!!errors.prompt || undefined"
              class="min-h-36 leading-relaxed"
              placeholder="Read leads.csv and write a CSV named summary.csv with one row per lead source."
            />
          </FormField>
        </section>

        <section class="min-w-0 space-y-4 p-4 sm:p-6" aria-labelledby="starting-data">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="space-y-1">
              <h2 id="starting-data" class="text-base">Starting data</h2>
              <p class="text-sm text-muted-foreground">
                The runner copies this file into each trial’s workspace.
              </p>
            </div>
            <Button
              v-if="!includeInput"
              type="button"
              variant="outline"
              size="sm"
              @click="includeInput = true"
              ><Plus /> Add input file</Button
            >
            <Button v-else type="button" variant="ghost" size="sm" @click="includeInput = false"
              ><X /> Remove input</Button
            >
          </div>
          <template v-if="includeInput">
            <FormField
              v-slot="{ descriptionId }"
              for="task-attachment"
              label="Upload sample data"
              :error="uploadError"
              hint="Choose a UTF-8 CSV or text file, or paste the contents below."
            >
              <Input
                :aria-describedby="descriptionId"
                id="task-attachment"
                type="file"
                accept=".csv,.tsv,.txt,.md,.json"
                class="max-w-full"
                @change="readAttachment"
              />
            </FormField>
            <FormField
              v-slot="{ descriptionId }"
              for="task-filename"
              label="Input filename"
              :error="errors['input.name']"
            >
              <Input
                :aria-describedby="descriptionId"
                id="task-filename"
                v-model="inputName"
                :maxlength="64"
                placeholder="leads.csv"
                :aria-invalid="!!errors['input.name'] || undefined"
              />
            </FormField>
            <FormField
              v-slot="{ descriptionId }"
              for="task-file"
              label="Input contents"
              :error="errors['input.content']"
            >
              <Textarea
                :aria-describedby="descriptionId"
                id="task-file"
                v-model="inputContent"
                :maxlength="TASK_TEXT_LIMIT"
                class="min-h-28 font-mono"
                :aria-invalid="!!errors['input.content'] || undefined"
              />
            </FormField>
            <TaskFilePreview v-if="Object.keys(previewFiles).length" :files="previewFiles" />
          </template>
        </section>

        <section class="min-w-0 space-y-5 p-4 sm:p-6" aria-labelledby="pass-check">
          <div class="space-y-1">
            <h2 id="pass-check" class="text-base">What counts as a pass?</h2>
            <p class="text-sm text-muted-foreground">
              The grader compares the result with the output you specify here.
            </p>
          </div>
          <FormField for="task-check" label="Check type">
            <Select v-model="checkType">
              <SelectTrigger id="task-check" class="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="answer">Exact final reply</SelectItem>
                <SelectItem value="file-text">Exact contents of an output file</SelectItem>
              </SelectContent>
            </Select>
          </FormField>
          <FormField
            v-slot="{ descriptionId }"
            v-if="checkType === 'file-text'"
            for="task-output-name"
            label="Output filename"
            :error="errors['check.path']"
          >
            <Input
              :aria-describedby="descriptionId"
              id="task-output-name"
              v-model="outputPath"
              :maxlength="64"
              placeholder="summary.csv"
              :aria-invalid="!!errors['check.path'] || undefined"
            />
          </FormField>
          <FormField
            v-slot="{ descriptionId }"
            for="expected-output"
            :label="checkType === 'answer' ? 'Expected reply' : 'Expected file contents'"
            :error="errors['check.expected']"
            hint="Letter case, spaces, and line breaks must match."
          >
            <Textarea
              :aria-describedby="descriptionId"
              id="expected-output"
              v-model="expected"
              :maxlength="TASK_TEXT_LIMIT"
              :aria-invalid="!!errors['check.expected'] || undefined"
              class="min-h-36 font-mono leading-relaxed"
            />
          </FormField>
        </section>

        <div class="space-y-3 px-4 py-4 sm:px-6">
          <p v-if="errors.form" role="alert" class="text-sm text-danger-foreground">
            {{ errors.form }}
          </p>
          <div class="flex flex-wrap items-center gap-3">
            <Button type="submit" :disabled="save.isPending.value || suites.isPending.value"
              ><FilePlus2 /> {{ save.isPending.value ? 'Saving…' : 'Save task' }}</Button
            >
            <Button variant="outline" as-child
              ><RouterLink :to="cancelTo">Cancel</RouterLink></Button
            >
            <p class="text-sm text-muted-foreground">
              Saving makes the task available for experiment planning.
            </p>
          </div>
        </div>
      </form>
      <DialogContent class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Create suite</DialogTitle>
          <DialogDescription
            >The new suite will be selected for this task. Your draft stays here.</DialogDescription
          >
        </DialogHeader>
        <SuiteCreateForm @created="selectCreatedSuite" @cancel="createSuiteOpen = false" />
      </DialogContent>
    </Dialog>
  </PageBody>
</template>
