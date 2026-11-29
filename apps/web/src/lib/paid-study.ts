import { computed } from 'vue';
import type { ExperimentSummary } from '@agent-evals/contracts';
import { useConfigs, useExperiments } from './queries';

/** Measured model spend also identifies exports imported into a fresh database. */
export function isPaidExperiment(experiment: ExperimentSummary): boolean {
  return experiment.spentUsd > 0;
}

export function usePaidStudy() {
  const experiments = useExperiments();
  const configs = useConfigs();
  const paidExperiments = computed(() => (experiments.data.value ?? []).filter(isPaidExperiment));
  const activeExperiments = computed(() =>
    (experiments.data.value ?? []).filter(
      (experiment) =>
        experiment.usesRealModel &&
        (experiment.status === 'running' || experiment.status === 'queued'),
    ),
  );
  const paidHistory = computed(() =>
    paidExperiments.value.filter(
      (experiment) => experiment.status !== 'running' && experiment.status !== 'queued',
    ),
  );
  const paidConfigs = computed(() => {
    const ids = new Set(
      paidExperiments.value.flatMap((e) => [e.baselineConfigId, e.candidateConfigId]),
    );
    return (configs.data.value ?? []).filter(
      (config) => ids.has(config.id) && config.definition.model.provider !== 'mock',
    );
  });
  return { experiments, configs, activeExperiments, paidExperiments, paidHistory, paidConfigs };
}

/** These IDs identify the frozen runs documented in docs/EXPERIMENT.md, including on import. */
const registered = {
  '75410dd8-d0d7-4cb3-a1cc-3b1763f72c98': {
    code: 'E0',
    label: 'Calibration',
    title: 'Do identical agents get the same result?',
    change: 'Identical Haiku configs on both sides',
    purpose:
      'A control that checks whether the platform reports a difference when the two setups are identical.',
  },
  '044285e5-ebd3-4b59-8b11-62a85c200a3e': {
    code: 'E1',
    label: 'Skill',
    title: 'Does the agency playbook help?',
    change: 'Haiku with the playbook skill · same model and tasks',
    purpose:
      'A positive control. The playbook supplies agency rules, and the trace shows whether the agent opened it.',
  },
  '94feae33-a3c5-4d90-8dfb-b84a2e739708': {
    code: 'E2',
    label: 'Memory',
    title: 'Does client memory help?',
    change: 'Haiku with client memory enabled · same model and tasks',
    purpose:
      'A positive control. We measured whether access to memory helps the agent apply current client facts among stale and similar entries.',
  },
  'b24f8da2-8e94-4008-9fdd-d1efaf4d653f': {
    code: 'E3',
    label: 'Model',
    title: 'Is Sonnet worth its higher cost?',
    change: 'Sonnet 5.5 replaces Haiku 5.5 · same tasks, tools, skills and memory',
    purpose:
      'The main comparison. The study valued one additional passed task at $2 and measured whether the extra passes justified the extra spend.',
  },
} satisfies Record<
  string,
  { code: string; label: string; title: string; change: string; purpose: string }
>;

export function registeredStudy(id: string) {
  return registered[id as keyof typeof registered];
}

const setupIds = new Set([
  'd2af6aca-6c76-421c-b678-65b79de616a0',
  '702f1edb-9c14-470b-b546-ade2a49de529',
  'dc4427e3-39b2-4bd9-84d1-95f5d4cd93a4',
  '2af27399-7d32-4156-b8ca-708640314d0d',
]);

export const isSetupExperiment = (experiment: ExperimentSummary) => setupIds.has(experiment.id);

export function sortStudy(experiments: ExperimentSummary[]) {
  return [...experiments].sort((a, b) =>
    (registeredStudy(a.id)?.code ?? 'Z').localeCompare(registeredStudy(b.id)?.code ?? 'Z'),
  );
}
