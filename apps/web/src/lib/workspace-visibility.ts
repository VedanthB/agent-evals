import type { ExperimentSummary } from '@agent-evals/contracts';

const validationSuiteId = 'crm-operations-pilot';
const validationExperimentIds = new Set([
  'd2af6aca-6c76-421c-b678-65b79de616a0',
  '702f1edb-9c14-470b-b546-ade2a49de529',
  'dc4427e3-39b2-4bd9-84d1-95f5d4cd93a4',
  '2af27399-7d32-4156-b8ca-708640314d0d',
]);

export function isWorkspaceSuite(id: string): boolean {
  return id !== validationSuiteId;
}

/** Preserve build-time validation evidence in the archive without surfacing it in the workspace. */
export function isWorkspaceExperiment(
  experiment: Pick<ExperimentSummary, 'id' | 'suiteId'>,
): boolean {
  return isWorkspaceSuite(experiment.suiteId) && !validationExperimentIds.has(experiment.id);
}
