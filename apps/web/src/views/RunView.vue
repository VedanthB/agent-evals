<script setup lang="ts">
import { agentDisplayName } from '@/lib/display-names';
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { onKeyStroke } from '@vueuse/core';
import { ArrowLeftRight, ChevronLeft, ChevronRight, CircleX, Files } from '@lucide/vue';
import type { Arm, FileMap, TreatmentCheck } from '@agent-evals/contracts';
import ArmLabel from '@/components/common/ArmLabel.vue';
import CodeBlock from '@/components/common/CodeBlock.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import PromptContent from '@/components/common/PromptContent.vue';
import OutcomeBadge from '@/components/common/OutcomeBadge.vue';
import SectionHeading from '@/components/common/SectionHeading.vue';
import TabNav from '@/components/common/TabNav.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import ChecksList from '@/components/runs/ChecksList.vue';
import ConversationView from '@/components/runs/ConversationView.vue';
import FileBrowser from '@/components/runs/FileBrowser.vue';
import RunFacts from '@/components/runs/RunFacts.vue';
import TraceTimeline from '@/components/runs/TraceTimeline.vue';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { taskSlug } from '@/lib/format';
import { useQueryParam } from '@/lib/route-state';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  useExperiment,
  useExperimentDefinition,
  useExperimentRuns,
  useRun,
  useRunArtifact,
  useRunTrace,
  useExperimentTask,
  useTaskIndex,
} from '@/lib/queries';
import { cn } from '@/lib/utils';
import { taskPath } from '@/lib/paths';

const props = defineProps<{ id: string }>();

const run = useRun(() => props.id);
const data = computed(() => run.data.value);
const live = computed(() => data.value !== undefined && data.value.status !== 'finished');
const experimentId = computed(() => data.value?.experimentId ?? '');

const experiment = useExperiment(experimentId);
const definition = useExperimentDefinition(experimentId);
const siblings = useExperimentRuns(experimentId);
// The task as this run saw it (the experiment's snapshot), not the catalog's current version.
const task = useExperimentTask(experimentId, () => data.value?.taskId ?? '');
const taskIndex = useTaskIndex();
const trace = useRunTrace(() => props.id);

const router = useRouter();
const tab = useQueryParam<'trace' | 'conversation' | 'files' | 'log'>('tab', 'trace', [
  'trace',
  'conversation',
  'files',
  'log',
]);
const workspace = useRunArtifact<FileMap>(
  () => props.id,
  'workspace',
  () => !!data.value && tab.value === 'files' && !live.value,
);
const messages = useRunArtifact<Record<string, unknown>[]>(
  () => props.id,
  'messages',
  () => !!data.value && tab.value === 'conversation' && !live.value,
);
const log = useRunArtifact<string>(
  () => props.id,
  'log',
  () => !!data.value && tab.value === 'log' && !live.value,
);

const otherArm = computed<Arm>(() => (data.value?.arm === 'baseline' ? 'candidate' : 'baseline'));
const counterpart = computed(() =>
  siblings.data.value?.find(
    (other) =>
      other.taskId === data.value?.taskId &&
      other.trial === data.value?.trial &&
      other.arm === otherArm.value,
  ),
);

/** Neighbouring runs in the experiment's order (task, config, trial), for stepping through. */
const position = computed(
  () => siblings.data.value?.findIndex((other) => other.id === props.id) ?? -1,
);
const previousRun = computed(() =>
  position.value > 0 ? siblings.data.value?.[position.value - 1] : undefined,
);
const nextRun = computed(() =>
  position.value >= 0 ? siblings.data.value?.[position.value + 1] : undefined,
);

function step(target: { id: string } | undefined) {
  if (target)
    void router.push({
      path: `/runs/${target.id}`,
      query: tab.value === 'trace' ? {} : { tab: tab.value },
    });
}

// J and K step through runs, as in most review tools; ignored while typing.
const typing = (event: KeyboardEvent) =>
  event.target instanceof HTMLElement &&
  (event.target.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName));
onKeyStroke(['j', 'k'], (event) => {
  if (typing(event) || event.metaKey || event.ctrlKey || event.altKey) return;
  step(event.key === 'j' ? nextRun.value : previousRun.value);
});

const configName = (arm: Arm) => {
  const config = definition.data.value?.configs[arm].definition;
  return config ? agentDisplayName(config.id, config.name) : undefined;
};
const taskTitle = computed(
  () => task.data.value?.title ?? (data.value ? taskSlug(data.value.taskId) : 'Run'),
);
const taskResultsPath = computed(() => {
  if (!data.value) return undefined;
  const params = new URLSearchParams({
    tab: 'tasks',
    focusTask: data.value.taskId,
    focusTrial: String(data.value.trial),
  });
  return `/experiments/${data.value.experimentId}?${params}`;
});
const treatment = computed(() => (data.value?.treatment ?? null) as TreatmentCheck | null);
const showTreatment = computed(
  () =>
    treatment.value !== null &&
    (Object.keys(treatment.value.skills).length > 0 || treatment.value.memory.expected > 0),
);
/** Why a failed run failed, in one line: its first failed required check and what it found. */
const failure = computed(() => {
  const failed = data.value?.checks.find((check) => !check.passed && check.required);
  if (!failed) return null;
  const { details, exists, path } = failed.evidence;
  const expected = task.data.value?.definition.checks.find(
    (check) => check.id === failed.checkId,
  )?.description;
  const text =
    typeof details === 'string' && details.trim()
      ? details.trim()
      : exists === false && typeof path === 'string'
        ? `The grader could not find ${path} in the workspace.`
        : (expected ?? 'See what the grader expected and found under Checks.');
  return { checkId: failed.checkId, text };
});

const changedSinceRun = computed(() => {
  const current = taskIndex.data.value?.find((t) => t.id === data.value?.taskId);
  return Boolean(current && task.data.value && current.contentHash !== task.data.value.contentHash);
});
</script>

<template>
  <PageHeader
    :crumbs="[
      { label: 'Experiments', to: '/experiments' },
      {
        label: experiment.data.value?.name ?? 'Experiment',
        to: experimentId ? `/experiments/${experimentId}` : undefined,
      },
      ...(data ? [{ label: 'Task results', to: taskResultsPath }] : []),
      { label: data ? `Trial ${data.trial}` : 'Run' },
    ]"
    :title="data ? taskTitle : undefined"
    :description="
      data
        ? 'One attempt by one Hermes setup. The grading checks and trace explain the outcome.'
        : undefined
    "
    :loading="run.isPending.value"
  >
    <template v-if="data" #meta>
      <OutcomeBadge :status="data.status" :outcome="data.outcome" />
      <ArmLabel :arm="data.arm" :name="configName(data.arm)" />
      <span class="tabular-nums">
        Trial {{ data.trial
        }}<template v-if="experiment.data.value">
          of {{ experiment.data.value.trialsPerTask }}</template
        >
        <template v-if="data.attempt > 1"> · attempt {{ data.attempt }}</template>
      </span>
    </template>
    <template v-if="data" #actions>
      <div class="flex items-center">
        <Tooltip>
          <TooltipTrigger as-child>
            <Button
              variant="outline"
              size="icon"
              class="rounded-r-none"
              :disabled="!previousRun"
              aria-label="Previous run"
              @click="step(previousRun)"
            >
              <ChevronLeft />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Previous run <kbd class="ml-1 font-mono">K</kbd></TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger as-child>
            <Button
              variant="outline"
              size="icon"
              class="-ml-px rounded-l-none"
              :disabled="!nextRun"
              aria-label="Next run"
              @click="step(nextRun)"
            >
              <ChevronRight />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Next run <kbd class="ml-1 font-mono">J</kbd></TooltipContent>
        </Tooltip>
      </div>
      <Button v-if="task.data.value" variant="outline" as-child>
        <RouterLink :to="{ path: taskPath(data.taskId), query: { experiment: experimentId } }">
          <Files aria-hidden="true" /> Task snapshot
        </RouterLink>
      </Button>
      <Button v-if="counterpart" variant="outline" as-child>
        <RouterLink :to="`/runs/${counterpart.id}`">
          <ArrowLeftRight />
          Same trial with {{ otherArm }}
          <OutcomeBadge
            :status="counterpart.status"
            :outcome="counterpart.outcome"
            class="-mr-1 h-5"
          />
        </RouterLink>
      </Button>
    </template>
  </PageHeader>

  <PageBody>
    <ErrorState
      v-if="run.isError.value"
      what="this run"
      :error="run.error.value"
      @retry="run.refetch()"
    />

    <template v-else-if="run.isPending.value">
      <Skeleton class="h-16 w-full" />
      <div class="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Skeleton class="h-96 w-full" />
        <Skeleton class="h-96 w-full" />
      </div>
    </template>

    <template v-else-if="data">
      <Alert v-if="data.outcome === 'errored'" class="border-warning/40 bg-warning-soft">
        <AlertTitle>The run could not be judged</AlertTitle>
        <AlertDescription>
          <p>{{ data.errorMessage ?? data.errorKind ?? 'Unknown error' }}</p>
          <p>Errored runs are excluded from the experiment’s statistics.</p>
        </AlertDescription>
      </Alert>
      <section
        v-else-if="data.outcome === 'failed' && failure"
        aria-labelledby="run-failure-heading"
        class="flex items-start gap-3 rounded-lg border border-danger/30 bg-danger-soft px-4 py-3.5 sm:px-5"
      >
        <CircleX class="mt-0.5 size-4 shrink-0 text-danger-foreground" aria-hidden="true" />
        <div class="min-w-0">
          <h2 id="run-failure-heading" class="text-sm font-semibold">
            First failed required check
          </h2>
          <p class="mt-1 text-sm wrap-anywhere">
            <code class="font-mono text-xs">{{ failure.checkId }}</code> · {{ failure.text }}
          </p>
        </div>
      </section>
      <Alert v-else-if="live">
        <AlertTitle>{{ data.status === 'queued' ? 'Waiting for a worker' : 'Running' }}</AlertTitle>
        <AlertDescription
          >The trace updates as the agent works; checks run after it stops.</AlertDescription
        >
      </Alert>

      <RunFacts :run="data" />

      <!-- On phones the trace follows the checks directly; reply and prompt come after. -->
      <div
        class="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[auto_1fr]"
      >
        <ChecksList
          class="min-w-0 lg:col-start-1 lg:row-start-1"
          :checks="data.checks"
          :definitions="task.data.value?.definition.checks"
          :live="live"
        />

        <Tabs
          v-model="tab"
          aria-labelledby="run-evidence-heading"
          class="min-w-0 gap-4 lg:col-start-2 lg:row-span-2 lg:row-start-1"
        >
          <SectionHeading id="run-evidence-heading" title="What the agent did" />
          <TabNav
            id="run-tabs"
            :tabs="[
              { value: 'trace', label: 'Trace' },
              { value: 'conversation', label: 'Conversation' },
              { value: 'files', label: 'Files' },
              { value: 'log', label: 'Log' },
            ]"
          />
          <TabsContent value="trace" class="space-y-3">
            <p class="text-sm text-muted-foreground">
              Hermes recorded these model calls and tool actions in order.
            </p>
            <Skeleton v-if="trace.isPending.value" class="h-64 w-full" />
            <ErrorState
              v-else-if="trace.isError.value"
              what="the trace"
              :error="trace.error.value"
              @retry="trace.refetch()"
            />
            <TraceTimeline v-else :events="trace.data.value?.events ?? []" :live="live" />
          </TabsContent>
          <TabsContent value="conversation">
            <p v-if="live" class="text-sm text-muted-foreground">
              Available when the run finishes.
            </p>
            <Skeleton v-else-if="messages.isPending.value" class="h-64 w-full" />
            <ErrorState
              v-else-if="messages.isError.value"
              what="the conversation"
              :error="messages.error.value"
              @retry="messages.refetch()"
            />
            <ConversationView
              v-else-if="messages.data.value"
              :messages="messages.data.value.content"
            />
          </TabsContent>
          <TabsContent value="files" class="space-y-3">
            <p v-if="live" class="text-sm text-muted-foreground">
              Available when the run finishes.
            </p>
            <Skeleton v-else-if="workspace.isPending.value" class="h-64 w-full" />
            <ErrorState
              v-else-if="workspace.isError.value"
              what="the workspace"
              :error="workspace.error.value"
              @retry="workspace.refetch()"
            />
            <template v-else-if="workspace.data.value">
              <p class="text-sm text-muted-foreground">
                The workspace as the agent left it, compared with the task’s starting files.
              </p>
              <FileBrowser
                :files="workspace.data.value.content"
                :before="task.data.value?.files.fixtures"
                empty-text="The workspace was empty."
              />
            </template>
          </TabsContent>
          <TabsContent value="log">
            <p v-if="live" class="text-sm text-muted-foreground">
              Available when the run finishes.
            </p>
            <Skeleton v-else-if="log.isPending.value" class="h-40 w-full" />
            <ErrorState
              v-else-if="log.isError.value"
              what="the log"
              :error="log.error.value"
              @retry="log.refetch()"
            />
            <template v-else-if="log.data.value">
              <p class="mb-2 text-sm text-muted-foreground">
                What the runner printed to standard error, with secrets removed.
              </p>
              <CodeBlock :code="log.data.value.content || '(empty)'" class="max-h-[36rem]" />
            </template>
          </TabsContent>
        </Tabs>

        <div class="min-w-0 space-y-6 lg:col-start-1 lg:row-start-2">
          <section aria-labelledby="reply-heading" class="space-y-3">
            <h2 id="reply-heading" class="text-base">Final reply</h2>
            <PromptContent v-if="data.finalResponse" :text="data.finalResponse" />
            <p
              v-else
              class="rounded-lg border border-dashed p-4 text-sm text-muted-foreground bg-card"
            >
              {{ live ? 'Not finished yet.' : 'The agent ended without a reply.' }}
            </p>
          </section>

          <section
            v-if="showTreatment && treatment"
            aria-labelledby="treatment-heading"
            class="space-y-3"
          >
            <h2 id="treatment-heading" class="text-base">Setup verification</h2>
            <ul class="divide-y rounded-lg border text-sm bg-card">
              <li
                v-for="(installed, skill) in treatment.skills"
                :key="skill"
                class="flex items-center justify-between gap-3 px-4 py-2.5"
              >
                <span
                  >Skill <span class="font-mono text-[13px]">{{ skill }}</span></span
                >
                <span :class="installed ? 'text-success-foreground' : 'text-danger-foreground'">{{
                  installed ? 'Installed' : 'Missing'
                }}</span>
              </li>
              <li
                v-if="treatment.memory.expected > 0"
                class="flex items-center justify-between gap-3 px-4 py-2.5"
              >
                <span>Memory entries in the system prompt</span>
                <span
                  :class="
                    treatment.memory.found === treatment.memory.expected
                      ? 'text-success-foreground'
                      : 'text-danger-foreground'
                  "
                  class="tabular-nums"
                >
                  {{ treatment.memory.found }} of {{ treatment.memory.expected }}
                </span>
              </li>
            </ul>
            <p class="text-xs text-muted-foreground">
              Skill files are checked in the Hermes home. Memory entries are checked against the
              system prompt.
            </p>
          </section>

          <Collapsible v-if="task.data.value" v-slot="{ open }">
            <section class="rounded-lg border bg-card">
              <CollapsibleTrigger
                class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
              >
                <span class="text-sm font-medium">Saved task prompt</span>
                <ChevronRight
                  :class="
                    cn('size-4 text-muted-foreground transition-transform', open && 'rotate-90')
                  "
                />
              </CollapsibleTrigger>
              <CollapsibleContent class="space-y-2 px-4 pb-4">
                <p v-if="changedSinceRun" class="text-xs text-warning-foreground">
                  The current task has changed. This prompt is from the experiment snapshot.
                </p>
                <PromptContent :text="task.data.value.definition.prompt" />
              </CollapsibleContent>
            </section>
          </Collapsible>
        </div>
      </div>
    </template>
  </PageBody>
</template>
