import { computed, reactive, ref, toRaw, watch } from 'vue';
import { refDebounced } from '@vueuse/core';
import { CreateExperimentSchema, type CreateExperiment } from '@agent-evals/contracts';
import { agentDisplayName, suiteDisplayName } from '@/lib/display-names';
import {
  useConfigs,
  useEstimate,
  useExperiment,
  useExperimentDefinition,
  useSuite,
  useSuites,
} from '@/lib/queries';

/** The editable plan, its initial selection and the estimate that matches its current settings. */
export function useExperimentPlan(query: (key: string) => string) {
  const configs = useConfigs();
  const suites = useSuites();
  const requestedTask = query('task');
  const form = reactive({
    name: '',
    hypothesis: '',
    suiteId: query('suite') || requestedTask.split('/')[0] || '',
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
  const tasksCopied = ref(false);
  let initialTaskSelected = false;
  watch(
    () => source.data.value,
    (experiment) => {
      if (!experiment || planCopied) return;
      planCopied = true;
      Object.assign(form, {
        name: `${experiment.name.slice(0, 112).trimEnd()} (rerun)`,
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
      if (
        tasksCopied.value ||
        !definition ||
        !loaded ||
        loaded.id !== definition.suite.definition.id
      )
        return;
      tasksCopied.value = true;
      const chosen = new Set(definition.tasks.map((task) => task.id));
      const all = loaded.tasks.map((task) => task.id);
      const kept = all.filter((id) => chosen.has(id));
      taskIds.value = kept.length === all.length ? null : kept;
    },
    { immediate: true },
  );

  watch(
    () => suite.data.value,
    (loaded) => {
      if (!loaded || !requestedTask || initialTaskSelected || query('from')) return;
      initialTaskSelected = true;
      if (loaded.tasks.some((task) => task.id === requestedTask)) taskIds.value = [requestedTask];
    },
    { immediate: true },
  );

  // The automated offline smoke path supplies these two IDs explicitly.
  const offlineSmoke = query('baseline') === 'mock-sloppy' && query('candidate') === 'mock-careful';
  const availableConfigs = computed(() =>
    (configs.data.value ?? []).filter(
      (c) => offlineSmoke === (c.definition.model.provider === 'mock'),
    ),
  );
  const baseline = computed(() =>
    availableConfigs.value.find((c) => c.id === form.baselineConfigId),
  );
  const candidate = computed(() =>
    availableConfigs.value.find((c) => c.id === form.candidateConfigId),
  );

  // Until someone types a name, suggest one from the plan; a duplicated experiment keeps its own.
  const nameTouched = ref(Boolean(query('from')));
  watch([baseline, candidate, () => suite.data.value?.name], ([b, c, suiteName]) => {
    if (nameTouched.value || !b || !c) return;
    const suggested =
      b.id === c.id
        ? `Calibration: ${agentDisplayName(b.id, b.name)}${suiteName ? ` on ${suiteDisplayName(form.suiteId, suiteName)}` : ''}`
        : `${agentDisplayName(c.id, c.name)} vs ${agentDisplayName(b.id, b.name)}`;
    form.name = suggested.slice(0, 120).trimEnd();
  });
  const taskCount = computed(() => taskIds.value?.length ?? suite.data.value?.tasks.length ?? 0);
  const taskSelectionLabel = computed(() => {
    const total = suite.data.value?.tasks.length ?? 0;
    const unit = total === 1 ? 'task' : 'tasks';
    return taskCount.value === total
      ? `${total} ${unit} selected`
      : `${taskCount.value} of ${total} ${unit} selected`;
  });
  const suiteHasMemory = computed(() => {
    const scenario = suite.data.value?.definition.scenario;
    return Boolean(scenario?.memory.length || scenario?.userProfile.length);
  });

  const examples = [
    {
      label: 'Test the playbook',
      name: 'Does the agency playbook help Haiku?',
      hypothesis:
        'Haiku with the playbook follows the agency’s rules more accurately and passes more tasks.',
      candidateConfigId: 'haiku-playbook',
      suiteId: 'agency-skills',
      budgetUsd: 1,
    },
    {
      label: 'Test client memory',
      name: 'Does client memory help Haiku?',
      hypothesis:
        'With client memory enabled, Haiku applies the latest client facts and passes more tasks.',
      candidateConfigId: 'haiku-memory',
      suiteId: 'agency-memory',
      budgetUsd: 1,
    },
    {
      label: 'Compare model cost',
      name: 'Does Sonnet improve results enough to justify the cost?',
      hypothesis: 'Sonnet improves the pass rate enough to justify the extra cost per attempt.',
      candidateConfigId: 'sonnet-baseline',
      suiteId: 'agency-core',
      budgetUsd: 10,
    },
  ];
  const availableExamples = computed(() =>
    examples.filter(
      (example) =>
        availableConfigs.value.some((config) => config.id === 'haiku-baseline') &&
        availableConfigs.value.some((config) => config.id === example.candidateConfigId) &&
        suites.data.value?.some((group) => group.id === example.suiteId),
    ),
  );

  function loadExample(example: (typeof examples)[number]) {
    nameTouched.value = true;
    initialTaskSelected = true;
    tasksCopied.value = true;
    planCopied = true;
    taskIds.value = null;
    errors.value = {};
    Object.assign(form, {
      name: example.name,
      hypothesis: example.hypothesis,
      suiteId: example.suiteId,
      baselineConfigId: 'haiku-baseline',
      candidateConfigId: example.candidateConfigId,
      trialsPerTask: 3,
      budgetUsd: example.budgetUsd,
    });
  }

  function swap() {
    [form.baselineConfigId, form.candidateConfigId] = [
      form.candidateConfigId,
      form.baselineConfigId,
    ];
  }

  function setTask(id: string, on: boolean) {
    const all = suite.data.value?.tasks.map((task) => task.id) ?? [];
    const current = new Set(taskIds.value ?? all);
    if (on) current.add(id);
    else current.delete(id);
    taskIds.value =
      current.size === all.length ? null : all.filter((taskId) => current.has(taskId));
  }

  const settings = computed(() => ({
    suiteId: form.suiteId,
    baselineConfigId: form.baselineConfigId,
    candidateConfigId: form.candidateConfigId,
    trialsPerTask: form.trialsPerTask,
    budgetUsd: form.budgetUsd,
    ...(taskIds.value ? { taskIds: taskIds.value } : {}),
  }));

  const payload = computed<CreateExperiment>(() => ({
    ...settings.value,
    name: form.name.trim(),
    hypothesis: form.hypothesis.trim(),
  }));

  // Typing the question never invalidates the estimate for the same settings.
  const estimatePlan = computed<CreateExperiment>(() => ({
    ...settings.value,
    name: 'Draft',
    hypothesis: 'Draft',
  }));
  const copyPending = computed(() => Boolean(query('from')) && !tasksCopied.value);
  const copyError = computed(() =>
    copyPending.value
      ? (source.error.value ?? sourceDefinition.error.value ?? suite.error.value)
      : null,
  );

  function retryCopy() {
    if (source.isError.value) return source.refetch();
    if (sourceDefinition.isError.value) return sourceDefinition.refetch();
    return suite.refetch();
  }

  const planReady = computed(
    () =>
      !copyPending.value &&
      Boolean(suite.data.value && baseline.value && candidate.value) &&
      taskCount.value > 0 &&
      CreateExperimentSchema.safeParse(estimatePlan.value).success,
  );
  const estimateInput = refDebounced(estimatePlan, 300);
  const estimatePlanCurrent = computed(
    () => planReady.value && toRaw(estimateInput.value) === estimatePlan.value,
  );
  const estimate = useEstimate(estimateInput, estimatePlanCurrent);
  const estimateReady = computed(
    () =>
      estimatePlanCurrent.value &&
      !estimate.isFetching.value &&
      !estimate.isPlaceholderData.value &&
      !estimate.isError.value &&
      Boolean(estimate.data.value),
  );
  const blocked = computed(() => Boolean(estimate.data.value?.blocker));

  function validate() {
    const validation = CreateExperimentSchema.safeParse(payload.value);
    const problems: Record<string, string> = {};
    if (!validation.success) {
      for (const issue of validation.error.issues) {
        problems[String(issue.path[0] ?? 'form')] ??= issue.message;
      }
    }
    if (!form.name.trim()) problems.name = 'Name the experiment.';
    if (!form.hypothesis.trim())
      problems.hypothesis = 'Write down what you expect before you run it.';
    if (!suite.data.value) problems.suiteId = 'Choose a task suite.';
    if (!baseline.value) problems.baselineConfigId = 'Choose the baseline agent setup.';
    if (!candidate.value) problems.candidateConfigId = 'Choose the candidate agent setup.';
    if (problems.trialsPerTask) problems.trialsPerTask = 'Use a whole number from 1 to 10.';
    if (problems.budgetUsd) problems.budgetUsd = 'Use an amount above $0 and at most $1,000.';
    if (suite.data.value && taskCount.value === 0) problems.taskIds = 'Choose at least one task.';
    errors.value = problems;
    return Object.keys(problems).length === 0;
  }

  return {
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
  };
}
