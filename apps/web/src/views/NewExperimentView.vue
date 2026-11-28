<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { refDebounced } from '@vueuse/core';
import { toast } from 'vue-sonner';
import { ArrowUpDown, ChevronRight } from '@lucide/vue';
import type { CreateExperiment } from '@agent-evals/contracts';
import ArmLabel from '@/components/common/ArmLabel.vue';
import ConfirmAction from '@/components/common/ConfirmAction.vue';
import FormField from '@/components/common/FormField.vue';
import ConfigDiff from '@/components/experiments/ConfigDiff.vue';
import EstimatePanel from '@/components/experiments/EstimatePanel.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/api';
import { usd } from '@/lib/format';
import {
  useConfigs,
  useCreateExperiment,
  useEstimate,
  useExperiment,
  useExperimentDefinition,
  useSuite,
  useSuites,
} from '@/lib/queries';
import { cn } from '@/lib/utils';

const route = useRoute();
const router = useRouter();
const configs = useConfigs();
const suites = useSuites();
const create = useCreateExperiment();

const query = (key: string) =>
  typeof route.query[key] === 'string' ? (route.query[key] as string) : '';

const form = reactive({
  name: '',
  hypothesis: '',
  suiteId: query('suite'),
  baselineConfigId: query('baseline'),
  candidateConfigId: query('candidate'),
  trialsPerTask: 3,
  budgetUsd: 5,
});
/** Null means every task in the suite. */
const taskIds = ref<string[] | null>(null);
const errors = ref<Record<string, string>>({});

// Duplicating an experiment copies its plan once (the source keeps polling while it runs, and
// later updates must not overwrite edits); the name says it is a rerun.
const source = useExperiment(() => query('from'));
const sourceDefinition = useExperimentDefinition(() => query('from'));
let planCopied = false;
let tasksCopied = false;
watch(
  () => source.data.value,
  (experiment) => {
    if (!experiment || planCopied) return;
    planCopied = true;
    Object.assign(form, {
      name: `${experiment.name} (rerun)`,
      hypothesis: experiment.hypothesis,
      suiteId: experiment.suiteId,
      baselineConfigId: experiment.baselineConfigId,
      candidateConfigId: experiment.candidateConfigId,
      trialsPerTask: experiment.trialsPerTask,
      budgetUsd: experiment.budgetUsd,
    });
  },
  { immediate: true },
);

const suite = useSuite(() => form.suiteId);
watch(
  () => form.suiteId,
  () => (taskIds.value = null),
);
// A duplicated subset experiment keeps its subset. This runs once the suite has loaded, after
// the suite change above has reset the selection.
watch(
  () => [sourceDefinition.data.value, suite.data.value] as const,
  ([definition, loaded]) => {
    if (tasksCopied || !definition || !loaded || loaded.id !== definition.suite.definition.id)
      return;
    tasksCopied = true;
    const chosen = new Set(definition.tasks.map((task) => task.id));
    const all = loaded.tasks.map((task) => task.id);
    const kept = all.filter((id) => chosen.has(id));
    taskIds.value = kept.length === all.length || kept.length === 0 ? null : kept;
  },
  { immediate: true },
);

const baseline = computed(() => configs.data.value?.find((c) => c.id === form.baselineConfigId));
const candidate = computed(() => configs.data.value?.find((c) => c.id === form.candidateConfigId));

// Until someone types a name, suggest one from the plan; a duplicated experiment keeps its own.
const nameTouched = ref(Boolean(query('from')));
watch([baseline, candidate, () => suite.data.value?.name], ([b, c, suiteName]) => {
  if (nameTouched.value || !b || !c) return;
  form.name =
    b.id === c.id
      ? `A/A check: ${b.name}${suiteName ? ` on ${suiteName}` : ''}`
      : `${c.name} vs ${b.name}${suiteName ? ` on ${suiteName}` : ''}`;
});
const taskCount = computed(() => taskIds.value?.length ?? suite.data.value?.tasks.length ?? 0);

function swap() {
  [form.baselineConfigId, form.candidateConfigId] = [form.candidateConfigId, form.baselineConfigId];
}

function setTask(id: string, on: boolean) {
  const all = suite.data.value?.tasks.map((task) => task.id) ?? [];
  const current = new Set(taskIds.value ?? all);
  if (on) current.add(id);
  else current.delete(id);
  taskIds.value = current.size === all.length ? null : all.filter((taskId) => current.has(taskId));
}

const payload = computed<CreateExperiment>(() => ({
  name: form.name.trim(),
  hypothesis: form.hypothesis.trim(),
  suiteId: form.suiteId,
  baselineConfigId: form.baselineConfigId,
  candidateConfigId: form.candidateConfigId,
  trialsPerTask: form.trialsPerTask,
  budgetUsd: form.budgetUsd,
  ...(taskIds.value ? { taskIds: taskIds.value } : {}),
}));

const planReady = computed(
  () =>
    Boolean(form.suiteId && form.baselineConfigId && form.candidateConfigId) &&
    Number.isInteger(form.trialsPerTask) &&
    form.trialsPerTask >= 1 &&
    form.trialsPerTask <= 10 &&
    form.budgetUsd > 0 &&
    (taskIds.value === null || taskIds.value.length > 0),
);

// The estimate only needs the plan; placeholder words stand in for an unfinished name.
const estimateInput = refDebounced(
  computed<CreateExperiment>(() => ({
    ...payload.value,
    name: payload.value.name || 'draft',
    hypothesis: payload.value.hypothesis || 'draft',
  })),
  300,
);
const estimate = useEstimate(estimateInput, planReady);

function validate() {
  const problems: Record<string, string> = {};
  if (!form.name.trim()) problems.name = 'Name the experiment.';
  if (!form.hypothesis.trim())
    problems.hypothesis = 'Write down what you expect before you run it.';
  if (!form.suiteId) problems.suiteId = 'Choose a suite.';
  if (!form.baselineConfigId) problems.baselineConfigId = 'Choose the baseline config.';
  if (!form.candidateConfigId) problems.candidateConfigId = 'Choose the candidate config.';
  if (!Number.isInteger(form.trialsPerTask) || form.trialsPerTask < 1 || form.trialsPerTask > 10)
    problems.trialsPerTask = 'Use a whole number from 1 to 10.';
  if (!(form.budgetUsd > 0) || form.budgetUsd > 1000)
    problems.budgetUsd = 'Use an amount above $0 and at most $1,000.';
  if (taskIds.value?.length === 0) problems.taskIds = 'Choose at least one task.';
  errors.value = problems;
  return Object.keys(problems).length === 0;
}

const confirming = ref(false);
function review() {
  if (validate()) confirming.value = true;
}

function start() {
  create.mutate(payload.value, {
    onSuccess: (experiment) => {
      toast.success('Experiment started', {
        description: `${experiment.progress.total} runs queued.`,
      });
      void router.push(`/experiments/${experiment.id}`);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.errors.length) {
        errors.value = Object.fromEntries(error.errors.map((e) => [e.path ?? 'form', e.message]));
      }
      toast.error(error instanceof Error ? error.message : 'Could not start the experiment.');
    },
  });
}

const free = computed(
  () => estimate.data.value?.arms.every((arm) => arm.runCostUsd === 0) ?? false,
);
const blocked = computed(() => Boolean(estimate.data.value?.blocker));
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Experiments', to: '/experiments' }, { label: 'New experiment' }]"
    title="New experiment"
    description="Run one suite under two configs. The report pairs results task by task and says whether the candidate is better, and how sure you can be."
  />

  <PageBody>
    <form
      class="grid items-start gap-10 xl:grid-cols-[minmax(0,46rem)_minmax(0,22rem)]"
      novalidate
      @submit.prevent="review"
    >
      <!-- Below xl the estimate sits between the form and the start button, so it is read first. -->
      <div class="space-y-10 rounded-lg border bg-card p-6 xl:col-start-1 xl:row-start-1">
        <section class="space-y-5" aria-labelledby="question-heading">
          <div>
            <h2 id="question-heading" class="flex items-center gap-2.5 text-base">
              <span
                class="flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-strong"
                >1</span
              >
              Question
            </h2>
            <p class="mt-1 text-sm text-muted-foreground">
              Saved with the experiment and shown next to its results.
            </p>
          </div>
          <FormField label="Name" for="experiment-name" :error="errors.name">
            <Input
              id="experiment-name"
              v-model="form.name"
              placeholder="e.g. Does the agency playbook help Haiku?"
              :aria-invalid="!!errors.name || undefined"
              @input="nameTouched = true"
            />
          </FormField>
          <FormField
            label="Hypothesis"
            for="experiment-hypothesis"
            :error="errors.hypothesis"
            hint="Write it before the results exist: what you expect to change, and why. Deciding afterwards what counts as a win is how false wins happen."
          >
            <Textarea
              id="experiment-hypothesis"
              v-model="form.hypothesis"
              rows="3"
              placeholder="e.g. With the playbook installed, the agent follows the agency’s SMS and tagging rules, so it passes more skill-sensitive tasks."
              :aria-invalid="!!errors.hypothesis || undefined"
            />
          </FormField>
        </section>

        <section class="space-y-5" aria-labelledby="configs-heading">
          <div>
            <h2 id="configs-heading" class="flex items-center gap-2.5 text-base">
              <span
                class="flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-strong"
                >2</span
              >
              Configs
            </h2>
            <p class="mt-1 text-sm text-muted-foreground">
              The candidate is compared against the baseline. Use the same config twice for an A/A
              check.
            </p>
          </div>
          <div class="grid items-end gap-3 md:grid-cols-[1fr_auto_1fr]">
            <FormField label="Baseline" for="experiment-baseline" :error="errors.baselineConfigId">
              <Select v-model="form.baselineConfigId">
                <SelectTrigger
                  id="experiment-baseline"
                  class="w-full"
                  :aria-invalid="!!errors.baselineConfigId || undefined"
                >
                  <SelectValue placeholder="Choose a config" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="config in configs.data.value"
                    :key="config.id"
                    :value="config.id"
                  >
                    {{ config.name }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              class="mb-0.5 justify-self-center"
              aria-label="Swap baseline and candidate"
              @click="swap"
            >
              <ArrowUpDown class="md:rotate-90" />
            </Button>
            <FormField
              label="Candidate"
              for="experiment-candidate"
              :error="errors.candidateConfigId"
            >
              <Select v-model="form.candidateConfigId">
                <SelectTrigger
                  id="experiment-candidate"
                  class="w-full"
                  :aria-invalid="!!errors.candidateConfigId || undefined"
                >
                  <SelectValue placeholder="Choose a config" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="config in configs.data.value"
                    :key="config.id"
                    :value="config.id"
                  >
                    {{ config.name }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </FormField>
          </div>
          <p class="text-sm text-muted-foreground">
            Need a variant?
            <RouterLink to="/configs" class="text-primary-strong underline underline-offset-2"
              >Duplicate a config</RouterLink
            >
            and change one setting.
          </p>
        </section>

        <section class="space-y-5" aria-labelledby="tasks-heading">
          <div>
            <h2 id="tasks-heading" class="flex items-center gap-2.5 text-base">
              <span
                class="flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-strong"
                >3</span
              >
              Tasks
            </h2>
            <p class="mt-1 text-sm text-muted-foreground">
              More tasks narrow the interval far more than more trials do.
            </p>
          </div>
          <FormField label="Suite" for="experiment-suite" :error="errors.suiteId">
            <Select v-model="form.suiteId">
              <SelectTrigger
                id="experiment-suite"
                class="w-full"
                :aria-invalid="!!errors.suiteId || undefined"
              >
                <SelectValue placeholder="Choose a suite" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="option in suites.data.value" :key="option.id" :value="option.id">
                  {{ option.name }} · {{ option.taskCount }} tasks
                </SelectItem>
              </SelectContent>
            </Select>
          </FormField>

          <Collapsible v-if="suite.data.value" v-slot="{ open }" class="rounded-lg border bg-card">
            <CollapsibleTrigger
              class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm"
            >
              <span>
                <span class="font-medium">{{
                  taskIds
                    ? `${taskIds.length} of ${suite.data.value.tasks.length} tasks`
                    : `All ${suite.data.value.tasks.length} tasks`
                }}</span>
                <span class="ml-2 text-muted-foreground">Choose a subset</span>
              </span>
              <ChevronRight
                :class="
                  cn('size-4 text-muted-foreground transition-transform', open && 'rotate-90')
                "
              />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <Separator />
              <div class="max-h-80 space-y-1 overflow-y-auto p-2">
                <Label
                  v-for="task in suite.data.value.tasks"
                  :key="task.id"
                  class="flex items-start gap-3 rounded-md px-2 py-2 font-normal hover:bg-muted/50"
                >
                  <Checkbox
                    class="mt-0.5"
                    :model-value="taskIds === null || taskIds.includes(task.id)"
                    @update:model-value="(on) => setTask(task.id, on === true)"
                  />
                  <span class="min-w-0">
                    <span class="block text-sm">{{ task.title }}</span>
                    <span class="block font-mono text-xs text-muted-foreground"
                      >{{ task.slug
                      }}<template v-if="task.tags.length">
                        · {{ task.tags.join(' · ') }}</template
                      ></span
                    >
                  </span>
                </Label>
              </div>
            </CollapsibleContent>
          </Collapsible>
          <p v-if="errors.taskIds" class="text-sm text-danger-foreground" role="alert">
            {{ errors.taskIds }}
          </p>
        </section>

        <section class="space-y-5" aria-labelledby="effort-heading">
          <h2 id="effort-heading" class="flex items-center gap-2.5 text-base">
            <span
              class="flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-strong"
              >4</span
            >
            Trials and budget
          </h2>
          <div class="grid gap-5 md:grid-cols-2">
            <FormField
              label="Trials per task"
              for="experiment-trials"
              :error="errors.trialsPerTask"
              hint="Each config attempts every task this many times (1–10)."
            >
              <Input
                id="experiment-trials"
                v-model.number="form.trialsPerTask"
                type="number"
                min="1"
                max="10"
                class="w-32 tabular-nums"
              />
            </FormField>
            <FormField
              label="Budget"
              for="experiment-budget"
              :error="errors.budgetUsd"
              hint="No run starts once the next one would go over it; runs already going finish."
            >
              <div class="relative w-40">
                <span
                  class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground"
                  >$</span
                >
                <Input
                  id="experiment-budget"
                  v-model.number="form.budgetUsd"
                  type="number"
                  min="0.01"
                  step="0.5"
                  class="pl-6 tabular-nums"
                />
              </div>
            </FormField>
          </div>
        </section>
      </div>

      <aside
        class="divide-y rounded-lg border xl:sticky xl:top-20 xl:col-start-2 xl:row-span-2 xl:row-start-1 bg-card"
      >
        <div class="p-5">
          <EstimatePanel
            :estimate="estimate.data.value"
            :loading="estimate.isFetching.value"
            :trials-per-task="form.trialsPerTask"
            :budget-usd="form.budgetUsd"
            :incomplete="
              planReady
                ? undefined
                : 'Choose a suite and two configs to see runs, cost and what this design can detect.'
            "
            :error="estimate.isError.value ? (estimate.error.value as Error).message : undefined"
          />
        </div>
        <section v-if="baseline && candidate" class="space-y-3 p-5" aria-labelledby="diff-heading">
          <h2 id="diff-heading" class="text-sm">What changes</h2>
          <div class="flex flex-col gap-1 text-[13px]">
            <ArmLabel arm="baseline" :name="baseline.name" />
            <ArmLabel arm="candidate" :name="candidate.name" />
          </div>
          <ConfigDiff :baseline="baseline.definition" :candidate="candidate.definition" />
        </section>
      </aside>

      <div class="flex flex-wrap items-center gap-3 border-t pt-6 xl:col-start-1 xl:row-start-2">
        <Button type="submit" :disabled="create.isPending.value || blocked">
          {{ create.isPending.value ? 'Starting…' : 'Review and start' }}
        </Button>
        <Button variant="ghost" as-child><RouterLink to="/experiments">Cancel</RouterLink></Button>
        <p v-if="blocked" class="text-sm text-danger-foreground">
          This plan can’t start yet; see the estimate.
        </p>
        <p v-else-if="errors.form" class="text-sm text-danger-foreground">{{ errors.form }}</p>
      </div>
    </form>

    <ConfirmAction
      v-model:open="confirming"
      title="Start this experiment?"
      confirm-label="Start experiment"
      @confirm="start"
    >
      <p class="text-foreground">
        <span class="font-medium">{{ candidate?.name }}</span> against
        <span class="font-medium">{{ baseline?.name }}</span> on
        <span class="font-medium">{{ suite.data.value?.name }}</span
        >.
      </p>
      <p>
        {{ estimate.data.value?.runs ?? '—' }} runs: {{ taskCount }} tasks ×
        {{ form.trialsPerTask }}
        trials on each config.
      </p>
      <p v-if="estimate.data.value?.detectablePoints">
        With {{ taskCount }} tasks it reliably detects differences of about
        {{ estimate.data.value.detectablePoints }} points or more.
      </p>
      <p v-if="free">It’s free: both configs use the offline mock model.</p>
      <p v-else-if="estimate.data.value?.totalCostUsd != null">
        Estimated cost {{ usd(estimate.data.value.totalCostUsd) }}. No run starts once the next one
        would go over your {{ usd(form.budgetUsd) }} budget; runs already going finish, so spending
        can end slightly above it if runs cost more than estimated.
      </p>
      <p v-else>
        No run starts once the next one would go over your {{ usd(form.budgetUsd) }} budget; runs
        already going finish.
      </p>
    </ConfirmAction>
  </PageBody>
</template>
