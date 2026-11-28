/**
 * The settings that change an agent's behaviour, formatted for people. Which fields exist and
 * whether they differ come from `configChanges` in @agent-evals/contracts, the same function
 * the report uses, so the form and the report always agree on what changed.
 */
import {
  configChanges,
  type AgentConfigDefinition,
  type ConfigField as ConfigFieldKey,
} from '@agent-evals/contracts';
import { providerLabel } from './labels';

export interface ConfigField {
  key: ConfigFieldKey;
  label: string;
  hint: string;
  /** Values are identifiers (model ids, toolset and skill names) and read best in monospace. */
  identifier?: boolean;
  value: (config: AgentConfigDefinition) => string;
}

const PLACEHOLDERS = new Set(['None', 'Default', '—']);

/** Whether a field's value should be set in monospace: identifiers yes, words no. */
export const isIdentifier = (field: ConfigField, value: string) =>
  Boolean(field.identifier) && !PLACEHOLDERS.has(value);

const list = (values: string[]) => (values.length ? [...values].sort().join(', ') : 'None');

export const configFields: ConfigField[] = [
  {
    key: 'model',
    label: 'Model',
    hint: 'The model Hermes calls, on the Claude API, through OpenRouter, or the offline mock.',
    identifier: true,
    value: (config) => config.model.id,
  },
  {
    key: 'provider',
    label: 'Provider',
    hint: 'Anthropic calls Claude directly; OpenRouter reaches other vendors through one key; mock is the free scripted agent.',
    value: (config) => providerLabel[config.model.provider],
  },
  {
    key: 'reasoning',
    label: 'Reasoning',
    hint: 'Extended thinking. Always explicit, so two configs never differ by a hidden default.',
    value: (config) =>
      config.model.reasoning.enabled
        ? `On${config.model.reasoning.effort ? `, ${config.model.reasoning.effort} effort` : ''}`
        : 'Off',
  },
  {
    key: 'routing',
    label: 'Provider routing',
    hint: 'OpenRouter only: which upstream providers may serve the model.',
    identifier: true,
    value: (config) => {
      const routing = config.model.routing;
      if (!routing?.order?.length && !routing?.allowed?.length) return 'Default';
      return [
        routing.order?.length ? `order ${routing.order.join(' › ')}` : '',
        routing.allowed?.length ? `only ${routing.allowed.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('; ');
    },
  },
  {
    key: 'mockErrorRate',
    label: 'Mock error rate',
    hint: 'Mock only: the share of runs in which the scripted agent skips a solution file.',
    value: (config) =>
      config.model.mockErrorRate === undefined
        ? '—'
        : `${Math.round(config.model.mockErrorRate * 100)}%`,
  },
  {
    key: 'toolsets',
    label: 'Toolsets',
    hint: 'Hermes toolsets the agent may use.',
    identifier: true,
    value: (config) => list(config.toolsets),
  },
  {
    key: 'skills',
    label: 'Skills',
    hint: 'Skills installed in the agent’s Hermes home before the run.',
    identifier: true,
    value: (config) => list(config.skills),
  },
  {
    key: 'memory',
    label: 'Memory',
    hint: 'When on, the suite’s scenario memory is loaded into Hermes’s MEMORY.md and USER.md.',
    value: (config) => (config.memory === 'on' ? 'On' : 'Off'),
  },
  {
    key: 'maxTurns',
    label: 'Max turns',
    hint: 'Model calls allowed per run; a task may set a lower limit.',
    value: (config) => String(config.maxTurns),
  },
];

export interface ConfigDifference {
  field: ConfigField;
  baseline: string;
  candidate: string;
  changed: boolean;
}

export function compareConfigs(
  baseline: AgentConfigDefinition,
  candidate: AgentConfigDefinition,
): ConfigDifference[] {
  const changed = new Set(configChanges(baseline, candidate).map((change) => change.field));
  return configFields.map((field) => ({
    field,
    baseline: field.value(baseline),
    candidate: field.value(candidate),
    changed: changed.has(field.key),
  }));
}
