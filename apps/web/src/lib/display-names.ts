// Labels for the sample catalog. IDs, provider names and recorded definitions stay intact.
const suites: Partial<Record<string, { name: string; purpose: string }>> = {
  'agency-core': {
    name: 'CRM data & scheduling',
    purpose:
      'General work such as cleaning contacts, reporting on a pipeline, and finding booking conflicts. The instructions and files contain everything needed.',
  },
  'agency-skills': {
    name: 'Agency rules & writing',
    purpose:
      'Tasks such as drafting SMS messages and tagging contacts. The agency playbook provides the rules the agent is expected to apply.',
  },
  'agency-memory': {
    name: 'Client facts & preferences',
    purpose:
      'Tasks such as calculating cancellation fees and finding available appointments. The agent has to apply the client’s current facts and preferences.',
  },
  'crm-operations': {
    name: 'CRM operations benchmark',
    purpose:
      'A held-out benchmark across contact cleanup, reconciliation, scheduling, and pipeline reporting.',
  },
  'crm-operations-pilot': {
    name: 'CRM operations pilot',
    purpose: 'Four separate tasks for checking difficulty and cost before the CRM benchmark.',
  },
};

const agents: Partial<Record<string, string>> = {
  'haiku-baseline': 'Haiku 5.5 · Standard',
  'haiku-playbook': 'Haiku 5.5 · Playbook',
  'haiku-memory': 'Haiku 5.5 · Client memory',
  'sonnet-baseline': 'Sonnet 5.5 · Standard',
};

export const sampleSuite = (id: string) => (Object.hasOwn(suites, id) ? suites[id] : undefined);
export const suiteDisplayName = (id: string, fallback: string): string =>
  sampleSuite(id)?.name ?? fallback;
export const agentDisplayName = (id: string, fallback: string): string =>
  (Object.hasOwn(agents, id) ? agents[id] : undefined) ?? fallback;
