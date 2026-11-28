/**
 * Server state for the app, through TanStack Query. Anything that changes while an
 * experiment runs is polled, and only while it is live; finished data is fetched once.
 */
import { computed, toValue, type MaybeRefOrGetter } from 'vue';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/vue-query';
import type {
  AgentConfigDefinition,
  ConfigRow,
  CreateExperiment,
  ExperimentDefinitionView,
  ExperimentEstimate,
  ExperimentReport,
  ExperimentSummary,
  HealthInfo,
  ModelInfo,
  RunDetailView,
  RunEventsPage,
  RunOutcome,
  RunSummary,
  RuntimeInfo,
  SkillRow,
  SuiteRow,
  SuiteWithTasks,
  TaskRow,
  TraceEventRow,
} from '@agent-evals/contracts';
import { api } from './api';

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
    refetchInterval: (query) =>
      query.state.data?.some((e) => isLive(e.status)) ? LIVE_POLL_MS : false,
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

export function useExperimentRuns(id: MaybeRefOrGetter<string>, live: MaybeRefOrGetter<boolean>) {
  return useQuery({
    queryKey: computed(() => queryKeys.runs(toValue(id))),
    queryFn: () => api.get<RunSummary[]>(`/experiments/${toValue(id)}/runs`),
    enabled: computed(() => toValue(id) !== ''),
    refetchInterval: () => (toValue(live) ? LIVE_POLL_MS : false),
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

/** All trace events of a run's latest attempt, following new ones while it is live. */
export function useRunTrace(id: MaybeRefOrGetter<string>, live: MaybeRefOrGetter<boolean>) {
  return useQuery({
    queryKey: computed(() => ['runs', toValue(id), 'trace'] as const),
    queryFn: async () => {
      const events: TraceEventRow[] = [];
      let afterSeq = 0;
      let page: RunEventsPage;
      do {
        page = await api.get<RunEventsPage>(`/runs/${toValue(id)}/events?afterSeq=${afterSeq}`);
        events.push(...page.events);
        afterSeq = page.events.at(-1)?.seq ?? afterSeq;
      } while (page.events.length === 500);
      return events;
    },
    refetchInterval: () => (toValue(live) ? LIVE_POLL_MS : false),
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

/** Task titles by task id, from every suite in the catalog. */
export function useTaskTitles() {
  const suites = useSuites();
  const details = useQueries({
    queries: computed(() =>
      (suites.data.value ?? []).map((suite) => ({
        queryKey: queryKeys.suite(suite.id),
        queryFn: () => api.get<SuiteWithTasks>(`/suites/${suite.id}`),
        staleTime: 5 * 60 * 1000,
      })),
    ),
  });
  return computed(() => {
    const titles = new Map<string, string>();
    for (const detail of details.value) {
      for (const task of detail.data?.tasks ?? []) titles.set(task.id, task.title);
    }
    return titles;
  });
}

export function useSuites() {
  return useQuery({ queryKey: queryKeys.suites, queryFn: () => api.get<SuiteRow[]>('/suites') });
}

export function useSuite(id: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => queryKeys.suite(toValue(id))),
    queryFn: () => api.get<SuiteWithTasks>(`/suites/${toValue(id)}`),
    enabled: computed(() => toValue(id) !== ''),
  });
}

export function useTask(id: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => queryKeys.task(toValue(id))),
    queryFn: () => api.get<TaskRow>(`/tasks/${toValue(id)}`),
    enabled: computed(() => toValue(id) !== ''),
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

export function useEstimate() {
  return useMutation({
    mutationFn: (input: CreateExperiment) =>
      api.post<ExperimentEstimate>('/experiments/estimate', input),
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
    mutationFn: (definition: AgentConfigDefinition) => api.post<ConfigRow>('/configs', definition),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.configs }),
  });
}
