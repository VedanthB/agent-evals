import { useQueries } from '@tanstack/vue-query';
import type {
  ExperimentDefinitionView,
  ExperimentSummary,
  SuiteDefinition,
  SuiteRow,
  TaskSummary,
} from '@agent-evals/contracts';
import { computed, toValue, type MaybeRefOrGetter } from 'vue';
import { api } from '@/lib/api';
import { suiteDisplayName } from '@/lib/display-names';
import { isPaidExperiment } from '@/lib/paid-study';
import { queryKeys, useExperiments, useSuites, useTaskIndex } from '@/lib/queries';

type TaskVersion = ExperimentDefinitionView['tasks'][number] & {
  experiment: ExperimentSummary;
};

export interface TaskCatalogEntry extends Omit<TaskSummary, 'source' | 'slug'> {
  source: TaskSummary['source'] | 'snapshot';
  versions: TaskVersion[];
}

export interface SuiteCatalogEntry {
  definition: SuiteDefinition;
  source: SuiteRow['source'] | 'snapshot';
  experiments: ExperimentSummary[];
  tasks: TaskCatalogEntry[];
}

/** The current catalog is for planning. Paid snapshots record what actually ran. */
export function useTaskCatalog({
  includeHistory = true,
  includeInternal = false,
}: { includeHistory?: MaybeRefOrGetter<boolean>; includeInternal?: boolean } = {}) {
  const index = useTaskIndex();
  const suiteIndex = useSuites({ includeInternal });
  const experiments = useExperiments();
  const paid = computed(() =>
    (experiments.data.value ?? [])
      .filter(isPaidExperiment)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  );
  const snapshots = useQueries({
    queries: computed(() =>
      (toValue(includeHistory) ? paid.value : []).map((experiment) => ({
        queryKey: queryKeys.definition(experiment.id),
        queryFn: () =>
          api.get<ExperimentDefinitionView>(`/experiments/${experiment.id}/definition`),
        select: (data: ExperimentDefinitionView) => ({ experiment, data }),
        staleTime: Infinity,
      })),
    ),
  });

  const catalog = computed(() => {
    const suites = new Map<string, SuiteCatalogEntry>();
    const tasks = new Map<string, TaskCatalogEntry>();

    for (const { id, definition, source } of suiteIndex.data.value ?? []) {
      suites.set(id, { definition, source, experiments: [], tasks: [] });
    }
    for (const task of index.data.value ?? []) {
      const suite = suites.get(task.suiteId);
      if (!suite) continue;
      const entry: TaskCatalogEntry = {
        ...task,
        suiteName: suiteDisplayName(task.suiteId, task.suiteName),
        versions: [],
      };
      tasks.set(task.id, entry);
      suite.tasks.push(entry);
    }

    // Keep historical tasks discoverable if their source file is later removed.
    for (const result of snapshots.value) {
      if (!result.data) continue;
      const { experiment, data } = result.data;
      const definition = data.suite.definition;
      let suite = suites.get(definition.id);
      if (!suite) {
        suite = { definition, source: 'snapshot', experiments: [], tasks: [] };
        suites.set(definition.id, suite);
      }
      suite.experiments.push(experiment);
      for (const snapshot of data.tasks) {
        let task = tasks.get(snapshot.id);
        if (!task) {
          task = {
            ...snapshot,
            suiteId: definition.id,
            suiteName: suiteDisplayName(definition.id, definition.name),
            source: 'snapshot',
            versions: [],
          };
          tasks.set(task.id, task);
          suite.tasks.push(task);
        }
        task.versions.push({
          ...snapshot,
          experiment,
        });
      }
    }

    for (const suite of suites.values()) {
      suite.tasks.sort((a, b) => a.title.localeCompare(b.title));
    }
    return { suites: [...suites.values()], tasks: [...tasks.values()] };
  });
  const error = computed(() => index.error.value ?? suiteIndex.error.value);
  const historyError = computed(
    () => experiments.error.value ?? snapshots.value.find((snapshot) => snapshot.isError)?.error,
  );

  return {
    suites: computed(() => catalog.value.suites),
    tasks: computed(() => catalog.value.tasks),
    isPending: computed(() => index.isPending.value || suiteIndex.isPending.value),
    historyPending: computed(
      () => experiments.isPending.value || snapshots.value.some((snapshot) => snapshot.isPending),
    ),
    error,
    historyError,
    retry: async () => {
      await Promise.all([index.refetch(), suiteIndex.refetch()]);
    },
    retryHistory: async () => {
      await Promise.all([
        experiments.refetch(),
        ...snapshots.value
          .filter((snapshot) => snapshot.isError)
          .map((snapshot) => snapshot.refetch()),
      ]);
    },
  };
}
