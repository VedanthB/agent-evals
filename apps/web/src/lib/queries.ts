/**
 * Server state for the app, through TanStack Query. Anything that changes while an
 * experiment runs is polled, and only while it is live; finished data is fetched once.
 */
import { computed, toValue, type MaybeRefOrGetter } from 'vue';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import type {
  CreateAgentConfig,
  CatalogTaskRow,
  ConfigRow,
  CreateExperiment,
  CreateTask,
  CreateSuite,
  ExperimentDefinitionView,
  ExperimentEstimate,
  ExperimentReport,
  ExperimentSummary,
  HealthInfo,
  ModelInfo,
  RunDetailView,
  RunEventsPage,
  RunOutcome,
  RunStatus,
  RunSummary,
  RuntimeInfo,
  SkillRow,
  SuiteRow,
  SuiteWithTasks,
  TaskRow,
  TaskSummary,
  TraceEventRow,
} from '@agent-evals/contracts';
import { api } from './api';
import { isWorkspaceExperiment, isWorkspaceSuite } from './workspace-visibility';

const LIVE_POLL_MS = 2_000;
const isLive = (status: string | undefined) => status === 'queued' || status === 'running';

export const queryKeys = {
  health: ['health'] as const,
  experiments: ['experiments'] as const,
  experiment: (id: string) => ['experiments', id] as const,
  report: (id: string) => ['experiments', id, 'report'] as const,
  definition: (id: string) => ['experiments', id, 'definition'] as const,
  runs: (id: string) => ['experiments', id, 'runs'] as const,
  run: (id: string) => ['runs', id] as const,
  trace: (id: string) => ['runs', id, 'trace'] as const,
  tasks: ['tasks'] as const,
  configs: ['configs'] as const,
  suites: ['suites'] as const,
  suite: (id: string) => ['suites', id] as const,
  task: (id: string) => ['tasks', id] as const,
  skills: ['skills'] as const,
  models: ['models'] as const,
  runtime: ['runtime'] as const,
};

export function useHealth() {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: () => api.get<HealthInfo>('/health'),
    refetchInterval: 15_000,
  });
}

export function useExperiments() {
  return useQuery({
    queryKey: queryKeys.experiments,
    queryFn: () => api.get<ExperimentSummary[]>('/experiments'),
    select: (experiments) => experiments.filter(isWorkspaceExperiment),
    refetchInterval: (query) =>
      query.state.data?.some((e) => isWorkspaceExperiment(e) && isLive(e.status))
        ? LIVE_POLL_MS
        : false,
  });
}

export function useExperiment(id: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => queryKeys.experiment(toValue(id))),
    queryFn: () => api.get<ExperimentSummary>(`/experiments/${toValue(id)}`),
    enabled: computed(() => toValue(id) !== ''),
    refetchInterval: (query) => (isLive(query.state.data?.status) ? LIVE_POLL_MS : false),
  });
}

export function useExperimentReport(id: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => queryKeys.report(toValue(id))),
    queryFn: () => api.get<ExperimentReport>(`/experiments/${toValue(id)}/report`),
    enabled: computed(() => toValue(id) !== ''),
    refetchInterval: (query) =>
      isLive(query.state.data?.experiment.status) ? LIVE_POLL_MS : false,
  });
}

export function useExperimentDefinition(id: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => queryKeys.definition(toValue(id))),
    queryFn: () => api.get<ExperimentDefinitionView>(`/experiments/${toValue(id)}/definition`),
    enabled: computed(() => toValue(id) !== ''),
    staleTime: Infinity,
  });
}

/**
 * An experiment's runs. Polls while any of them is queued or running, judged from its own
 * data so it neither stops early nor misses the last run finishing.
 */
export function useExperimentRuns(id: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => queryKeys.runs(toValue(id))),
    queryFn: () => api.get<RunSummary[]>(`/experiments/${toValue(id)}/runs`),
    enabled: computed(() => toValue(id) !== ''),
    refetchInterval: (query) =>
      query.state.data?.some((run) => run.status !== 'finished') ? LIVE_POLL_MS : false,
  });
}

export function useRun(id: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => queryKeys.run(toValue(id))),
    queryFn: () => api.get<RunDetailView>(`/runs/${toValue(id)}`),
    refetchInterval: (query) =>
      query.state.data && query.state.data.status !== 'finished' ? LIVE_POLL_MS : false,
  });
}

/** The trace of a run's latest attempt, as far as it has been read. */
export interface RunTrace {
  attempt: number;
  status: RunStatus;
  events: TraceEventRow[];
  /** Where the next poll continues from. */
  cursor: number;
}

/**
 * The trace of a run's latest attempt. Each poll asks only for events after the last one it
 * has, and it polls until the server reports the run finished, which it reads before the
 * events, so the last page is complete. A retry starts a new attempt and a fresh trace.
 */
export function useRunTrace(id: MaybeRefOrGetter<string>) {
  const client = useQueryClient();
  return useQuery({
    queryKey: computed(() => queryKeys.trace(toValue(id))),
    queryFn: async (): Promise<RunTrace> => {
      const runId = toValue(id);
      let trace = client.getQueryData<RunTrace>(queryKeys.trace(runId));
      for (;;) {
        const after = trace?.cursor ?? 0;
        const page = await api.get<RunEventsPage>(`/runs/${runId}/events?after=${after}`);
        if (trace && page.attempt !== trace.attempt && after > 0) {
          trace = undefined; // a new attempt: read it from its first event
          continue;
        }
        trace = {
          attempt: page.attempt,
          status: page.status,
          events: [...(trace?.events ?? []), ...page.events],
          cursor: page.cursor,
        };
        if (!page.hasMore || page.events.length === 0) return trace;
      }
    },
    refetchInterval: (query) =>
      query.state.data && query.state.data.status !== 'finished' ? LIVE_POLL_MS : false,
  });
}

export function useRunArtifact<T>(
  id: MaybeRefOrGetter<string>,
  kind: 'workspace' | 'messages' | 'log',
  enabled: MaybeRefOrGetter<boolean>,
) {
  return useQuery({
    queryKey: computed(() => ['runs', toValue(id), 'artifact', kind] as const),
    queryFn: () =>
      api.get<{ kind: string; sizeBytes: number; content: T }>(
        `/runs/${toValue(id)}/artifacts/${kind}`,
      ),
    enabled: computed(() => toValue(enabled)),
    retry: false,
  });
}

export function useConfigs() {
  return useQuery({ queryKey: queryKeys.configs, queryFn: () => api.get<ConfigRow[]>('/configs') });
}

/** The latest finished runs across experiments, e.g. the newest failures to look into. */
export function useRecentRuns(outcome: RunOutcome | undefined, limit: number) {
  return useQuery({
    queryKey: ['runs', 'recent', outcome ?? 'any', limit] as const,
    queryFn: () =>
      api.get<RunSummary[]>(`/runs?limit=${limit}${outcome ? `&outcome=${outcome}` : ''}`),
    refetchInterval: 10_000,
  });
}

/** Every task's id, title, suite and tags: a few kilobytes, for search and run lists. */
export function useTaskIndex() {
  return useQuery({
    queryKey: queryKeys.tasks,
    queryFn: () => api.get<TaskSummary[]>('/tasks'),
    staleTime: 5 * 60 * 1000,
  });
}

/** Task titles by task id, from the task index. */
export function useTaskTitles() {
  const index = useTaskIndex();
  return computed(() => new Map((index.data.value ?? []).map((task) => [task.id, task.title])));
}

export function useSuites({ includeInternal = false } = {}) {
  return useQuery({
    queryKey: queryKeys.suites,
    queryFn: () => api.get<SuiteRow[]>('/suites'),
    select: (suites) =>
      includeInternal ? suites : suites.filter((suite) => isWorkspaceSuite(suite.id)),
  });
}

export function useSuite(id: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => queryKeys.suite(toValue(id))),
    queryFn: () => api.get<SuiteWithTasks>(`/suites/${toValue(id)}`),
    enabled: computed(() => toValue(id) !== ''),
  });
}

/** A task exactly as an experiment ran it, from the experiment's snapshot; never changes. */
export function useExperimentTask(
  experimentId: MaybeRefOrGetter<string>,
  taskId: MaybeRefOrGetter<string>,
) {
  return useQuery({
    queryKey: computed(
      () => [...queryKeys.experiment(toValue(experimentId)), 'tasks', toValue(taskId)] as const,
    ),
    queryFn: () =>
      api.get<TaskRow>(`/experiments/${toValue(experimentId)}/tasks/${toValue(taskId)}`),
    enabled: computed(() => toValue(experimentId) !== '' && toValue(taskId) !== ''),
    staleTime: Infinity,
  });
}

export function useTask(id: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => queryKeys.task(toValue(id))),
    queryFn: () => api.get<CatalogTaskRow>(`/tasks/${toValue(id)}`),
    enabled: computed(() => toValue(id) !== ''),
  });
}

export function useCreateSuite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSuite) => api.post<SuiteRow>('/suites', input),
    onSuccess: (suite) => {
      client.setQueryData<SuiteWithTasks>(queryKeys.suite(suite.id), { ...suite, tasks: [] });
      return client.invalidateQueries({ queryKey: queryKeys.suites, exact: true });
    },
  });
}

export function useCreateTask() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (draft: CreateTask) => api.post<CatalogTaskRow>('/tasks', draft),
    onSuccess: (task) => {
      client.setQueryData(queryKeys.task(task.id), task);
      return Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.tasks, exact: true }),
        client.invalidateQueries({ queryKey: queryKeys.suites }),
      ]);
    },
  });
}

export function useSkills() {
  return useQuery({ queryKey: queryKeys.skills, queryFn: () => api.get<SkillRow[]>('/skills') });
}

export function useModels() {
  return useQuery({
    queryKey: queryKeys.models,
    queryFn: () => api.get<ModelInfo[]>('/models'),
    staleTime: 60 * 60 * 1000,
  });
}

export function useRuntime() {
  return useQuery({
    queryKey: queryKeys.runtime,
    queryFn: () => api.get<RuntimeInfo>('/runtime'),
    staleTime: Infinity,
  });
}

/** Cost, duration and sensitivity of a draft plan; shows the last estimate while the next loads. */
export function useEstimate(
  input: MaybeRefOrGetter<CreateExperiment>,
  enabled: MaybeRefOrGetter<boolean>,
) {
  return useQuery({
    queryKey: computed(() => ['estimate', toValue(input)] as const),
    queryFn: () => api.post<ExperimentEstimate>('/experiments/estimate', toValue(input)),
    enabled: computed(() => toValue(enabled)),
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useCreateExperiment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateExperiment) => api.post<ExperimentSummary>('/experiments', input),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.experiments }),
  });
}

export function useExperimentAction(action: 'cancel' | 'retry-errored') {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<ExperimentSummary>(`/experiments/${id}/${action}`),
    onSuccess: (_data, id) =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.experiment(id) }),
        client.invalidateQueries({ queryKey: queryKeys.experiments, exact: true }),
      ]),
  });
}

export function useCreateConfig() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (draft: CreateAgentConfig) => api.post<ConfigRow>('/configs', draft),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.configs }),
  });
}
