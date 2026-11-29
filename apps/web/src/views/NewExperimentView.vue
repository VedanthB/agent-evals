<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import { ArrowUpDown, ChevronRight } from '@lucide/vue';
import ArmLabel from '@/components/common/ArmLabel.vue';
import ConfirmAction from '@/components/common/ConfirmAction.vue';
import FormField from '@/components/common/FormField.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import ConfigDiff from '@/components/experiments/ConfigDiff.vue';
import EstimatePanel from '@/components/experiments/EstimatePanel.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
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
import { agentDisplayName, suiteDisplayName } from '@/lib/display-names';
import { usd } from '@/lib/format';
import { useCreateExperiment } from '@/lib/queries';
import { useExperimentPlan } from './use-experiment-plan';
import { cn } from '@/lib/utils';

const route = useRoute();
const router = useRouter();
const create = useCreateExperiment();

const query = (key: string) => {
  const value = route.query[key];
  return typeof value === 'string' ? value : '';
};
const {
  configs,
  suites,
  form,
  taskIds,
  errors,
  suite,
  baseline,
  candidate,
  availableConfigs,
  nameTouched,
  taskCount,
  taskSelectionLabel,
  suiteHasMemory,
  availableExamples,
  loadExample,
  swap,
  setTask,
  payload,
  planReady,
  estimate,
  estimateReady,
  blocked,
  copyPending,
  copyError,
  retryCopy,
  validate,
  requestedTask,
} = useExperimentPlan(query);
const planForm = ref<HTMLFormElement>();

const confirming = ref(false);
let confirmedPlan: typeof payload.value | undefined;
async function review() {
  if (!validate()) {
    await nextTick();
    planForm.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    return;
  }
  if (estimateReady.value && !blocked.value) {
    confirmedPlan = payload.value;
    confirming.value = true;
  }
}

function start() {
  if (!estimateReady.value || blocked.value || confirmedPlan !== payload.value) {
    toast.error('The run plan changed. Review the current estimate before starting.');
    return;
  }
  create.mutate(confirmedPlan, {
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
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Experiments', to: '/experiments' }, { label: 'Plan experiment' }]"
    title="Plan experiment"
    description="Choose two agent setups, give them the same tasks, and review the predicted run count and cost."
  />

  <PageBody>
    <ErrorState
      v-if="configs.isError.value || suites.isError.value"
      what="the experiment options"
      :error="configs.error.value ?? suites.error.value"
      @retry="
        () => {
          configs.refetch();
          suites.refetch();
        }
      "
    />
    <ErrorState
      v-else-if="copyError"
      what="the saved run plan"
      :error="copyError"
      @retry="retryCopy()"
    >
      <Button variant="outline" size="sm" as-child>
        <RouterLink to="/experiments/new">Start a blank plan</RouterLink>
      </Button>
    </ErrorState>
    <div v-else-if="copyPending" role="status" class="space-y-3">
      <p class="text-sm text-muted-foreground">Loading the saved run plan…</p>
      <Skeleton class="h-40 max-w-3xl" />
    </div>
    <template v-else>
      <section
        v-if="availableExamples.length && !query('from') && !query('suite') && !requestedTask"
        aria-labelledby="examples-heading"
        class="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-subtle p-4"
      >
        <div>
          <h2 id="examples-heading" class="text-sm font-semibold">Start with an example plan</h2>
          <p class="mt-1 text-sm text-muted-foreground">
            Fill in the form with a saved example. You can edit any setting before you start.
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button
            v-for="example in availableExamples"
            :key="example.label"
            type="button"
            variant="outline"
            size="sm"
            @click="loadExample(example)"
          >
            {{ example.label }}
          </Button>
        </div>
      </section>
      <form
        ref="planForm"
        class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.47fr)]"
        novalidate
        @submit.prevent="review"
      >
        <div class="min-w-0 divide-y rounded-xl border bg-card px-4 sm:px-6">
          <section class="space-y-5 py-5 sm:py-6" aria-labelledby="question-heading">
            <div>
              <h2 id="question-heading" class="flex items-center gap-2.5 text-base">
                <span
                  class="flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-strong"
                  >1</span
                >
                Question
              </h2>
              <p class="mt-1 text-sm text-muted-foreground">
                State what you’re changing and the result you expect.
              </p>
            </div>
            <FormField
              v-slot="{ descriptionId }"
              label="Name"
              for="experiment-name"
              :error="errors.name"
            >
              <Input
                :aria-describedby="descriptionId"
                id="experiment-name"
                v-model="form.name"
                placeholder="e.g. Does the agency playbook help Haiku?"
                :aria-invalid="!!errors.name || undefined"
                @input="nameTouched = true"
              />
            </FormField>
            <FormField
              v-slot="{ descriptionId }"
              label="Hypothesis"
              for="experiment-hypothesis"
              :error="errors.hypothesis"
              hint="Describe the outcome you expect and why the change should affect it."
            >
              <Textarea
                :aria-describedby="descriptionId"
                id="experiment-hypothesis"
                v-model="form.hypothesis"
                rows="3"
                placeholder="e.g. With the playbook installed, the agent follows the agency’s SMS and tagging rules, so it passes more skill-sensitive tasks."
                :aria-invalid="!!errors.hypothesis || undefined"
              />
            </FormField>
          </section>

          <section class="space-y-5 py-5 sm:py-6" aria-labelledby="configs-heading">
            <div>
              <h2 id="configs-heading" class="flex items-center gap-2.5 text-base">
                <span
                  class="flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-strong"
                  >2</span
                >
                Agent setups
              </h2>
              <p class="mt-1 text-sm text-muted-foreground">
                The baseline is your reference. The candidate is the version you want to test. Each
                setup selects a model, tools, skills, and memory for Hermes.
              </p>
            </div>
            <div class="grid items-end gap-3 md:grid-cols-[1fr_auto_1fr]">
              <FormField
                v-slot="{ descriptionId }"
                label="Baseline"
                for="experiment-baseline"
                :error="errors.baselineConfigId"
              >
                <Select v-model="form.baselineConfigId">
                  <SelectTrigger
                    :aria-describedby="descriptionId"
                    id="experiment-baseline"
                    class="w-full"
                    :aria-invalid="!!errors.baselineConfigId || undefined"
                  >
                    <SelectValue placeholder="Choose an agent setup" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem
                      v-for="config in availableConfigs"
                      :key="config.id"
                      :value="config.id"
                    >
                      {{ agentDisplayName(config.id, config.name) }}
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
                v-slot="{ descriptionId }"
                label="Candidate"
                for="experiment-candidate"
                :error="errors.candidateConfigId"
              >
                <Select v-model="form.candidateConfigId">
                  <SelectTrigger
                    :aria-describedby="descriptionId"
                    id="experiment-candidate"
                    class="w-full"
                    :aria-invalid="!!errors.candidateConfigId || undefined"
                  >
                    <SelectValue placeholder="Choose an agent setup" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem
                      v-for="config in availableConfigs"
                      :key="config.id"
                      :value="config.id"
                    >
                      {{ agentDisplayName(config.id, config.name) }}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
            </div>
            <p class="text-sm text-muted-foreground">
              Need a variant?
              <RouterLink to="/configs" class="text-primary-strong underline underline-offset-2"
                >Duplicate an agent setup</RouterLink
              >
              and change one setting.
            </p>
          </section>

          <section class="space-y-5 py-5 sm:py-6" aria-labelledby="tasks-heading">
            <div>
              <h2 id="tasks-heading" class="flex items-center gap-2.5 text-base">
                <span
                  class="flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-strong"
                  >3</span
                >
                Tasks
              </h2>
              <p class="mt-1 text-sm text-muted-foreground">
                Both setups receive the same prompt and starting files. The grader uses the same
                checks on both results.
              </p>
            </div>
            <FormField
              v-slot="{ descriptionId }"
              label="Task suite"
              for="experiment-suite"
              :error="errors.suiteId"
            >
              <Select v-model="form.suiteId">
                <SelectTrigger
                  :aria-describedby="descriptionId"
                  id="experiment-suite"
                  class="w-full"
                  :aria-invalid="!!errors.suiteId || undefined"
                >
                  <SelectValue placeholder="Choose a suite" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="option in suites.data.value"
                    :key="option.id"
                    :value="option.id"
                  >
                    {{ suiteDisplayName(option.id, option.name) }} · {{ option.taskCount }}
                    {{ option.taskCount === 1 ? 'task' : 'tasks' }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <ErrorState
              v-if="suite.isError.value"
              what="this suite"
              :error="suite.error.value"
              @retry="suite.refetch()"
            />
            <div
              v-else-if="suite.data.value?.tasks.length === 0"
              class="space-y-2 rounded-lg border border-dashed p-3"
            >
              <p class="text-sm text-muted-foreground">
                This suite is ready for its first task. Add one before planning any runs.
              </p>
              <Button variant="outline" size="sm" as-child>
                <RouterLink :to="{ name: 'task-new', query: { suite: form.suiteId } }"
                  >Add first task</RouterLink
                >
              </Button>
            </div>
            <Collapsible
              v-else-if="suite.data.value"
              v-slot="{ open }"
              class="rounded-lg border bg-card"
            >
              <CollapsibleTrigger
                class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm"
              >
                <span>
                  <span class="font-medium">{{ taskSelectionLabel }}</span>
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
            <p v-if="suiteHasMemory" class="text-sm text-muted-foreground">
              This suite has shared starting facts. Hermes loads them in each trial for setups with
              memory on.
            </p>
            <p v-if="errors.taskIds" class="text-sm text-danger-foreground" role="alert">
              {{ errors.taskIds }}
            </p>
          </section>

          <section class="space-y-5 py-5 sm:py-6" aria-labelledby="effort-heading">
            <h2 id="effort-heading" class="flex items-center gap-2.5 text-base">
              <span
                class="flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-strong"
                >4</span
              >
              Trials and budget
            </h2>
            <div class="grid gap-5 md:grid-cols-2">
              <FormField
                v-slot="{ descriptionId }"
                label="Trials per task"
                for="experiment-trials"
                :error="errors.trialsPerTask"
                hint="Each config attempts every task this many times (1–10)."
              >
                <Input
                  :aria-describedby="descriptionId"
                  id="experiment-trials"
                  v-model.number="form.trialsPerTask"
                  type="number"
                  min="1"
                  max="10"
                  class="w-32 tabular-nums"
                  :aria-invalid="!!errors.trialsPerTask || undefined"
                />
              </FormField>
              <FormField
                v-slot="{ descriptionId }"
                label="Budget"
                for="experiment-budget"
                :error="errors.budgetUsd"
                hint="The scheduler starts runs while their forecast fits the remaining budget."
              >
                <div class="relative w-40">
                  <span
                    class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground"
                    >$</span
                  >
                  <Input
                    :aria-describedby="descriptionId"
                    id="experiment-budget"
                    v-model.number="form.budgetUsd"
                    type="number"
                    min="0.01"
                    step="0.5"
                    class="pl-6 tabular-nums"
                    :aria-invalid="!!errors.budgetUsd || undefined"
                  />
                </div>
              </FormField>
            </div>
          </section>
        </div>

        <aside
          class="min-w-0 divide-y rounded-xl border bg-card lg:sticky lg:top-20"
          aria-label="Run plan summary"
        >
          <section
            v-if="baseline && candidate"
            class="space-y-3 p-4 sm:p-5"
            aria-labelledby="diff-heading"
          >
            <h2 id="diff-heading" class="text-base">What changes</h2>
            <div class="flex flex-col gap-1 text-[13px]">
              <ArmLabel arm="baseline" :name="agentDisplayName(baseline.id, baseline.name)" />
              <ArmLabel arm="candidate" :name="agentDisplayName(candidate.id, candidate.name)" />
            </div>
            <ConfigDiff :baseline="baseline.definition" :candidate="candidate.definition" />
          </section>
          <div class="p-4 sm:p-5">
            <EstimatePanel
              :estimate="estimate.data.value"
              :loading="planReady && !estimateReady && !estimate.isError.value"
              :budget-usd="form.budgetUsd"
              :incomplete="
                planReady
                  ? undefined
                  : 'Select two agent setups and at least one task to see the estimated cost and what the comparison can detect.'
              "
              :error="estimate.isError.value ? (estimate.error.value as Error).message : undefined"
            />
          </div>
          <div class="flex flex-wrap items-center gap-2 p-4 sm:p-5">
            <Button
              type="submit"
              :disabled="create.isPending.value || (planReady && (!estimateReady || blocked))"
            >
              {{ create.isPending.value ? 'Starting…' : 'Review run plan' }}
            </Button>
            <Button variant="ghost" as-child
              ><RouterLink to="/experiments">Cancel</RouterLink></Button
            >
            <p v-if="errors.form" class="w-full text-sm text-danger-foreground" role="alert">
              {{ errors.form }}
            </p>
          </div>
        </aside>
      </form>
    </template>

    <ConfirmAction
      v-model:open="confirming"
      title="Start this experiment?"
      confirm-label="Start experiment"
      @confirm="start"
    >
      <p class="text-foreground">
        <span class="font-medium">{{
          candidate && agentDisplayName(candidate.id, candidate.name)
        }}</span>
        against
        <span class="font-medium">{{
          baseline && agentDisplayName(baseline.id, baseline.name)
        }}</span>
        on
        <span class="font-medium">{{
          suite.data.value && suiteDisplayName(suite.data.value.id, suite.data.value.name)
        }}</span
        >.
      </p>
      <p>
        {{ estimate.data.value?.runs ?? '—' }} runs: {{ taskCount }} tasks ×
        {{ form.trialsPerTask }}
        trials on each config.
      </p>
      <p v-if="estimate.data.value?.detectablePoints === null" class="text-warning-foreground">
        This set can score individual trials. Add tasks to reach the six-task minimum for a verdict.
      </p>
      <p v-else-if="estimate.data.value?.detectablePoints">
        With {{ taskCount }} tasks it reliably detects differences of about
        {{ estimate.data.value.detectablePoints }} points or more.
      </p>
      <p v-if="free">It’s free: both configs use the offline mock model.</p>
      <p v-else-if="estimate.data.value?.totalCostUsd != null">
        Estimated cost {{ usd(estimate.data.value.totalCostUsd) }} with a {{ usd(form.budgetUsd) }}
        budget. The scheduler stops starting runs when they would exceed the budget. Final spend can
        go over if the runs already underway cost more than forecast.
      </p>
      <p
        v-if="
          estimate.data.value?.totalCostUsd != null &&
          estimate.data.value.totalCostUsd > form.budgetUsd
        "
        class="text-warning-foreground"
      >
        This estimate exceeds your budget. The experiment may stop before all trials finish.
      </p>
      <p v-else-if="!free && estimate.data.value?.totalCostUsd == null">
        No run starts once the next one would go over your {{ usd(form.budgetUsd) }} budget; runs
        already going finish.
      </p>
    </ConfirmAction>
  </PageBody>
</template>
