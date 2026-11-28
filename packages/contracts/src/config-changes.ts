/**
 * What an experiment varies: the config settings that change an agent's behaviour, and a
 * field-by-field diff of two configs. The report's "what changed" and the new-experiment form
 * both use this, so they always agree. Names and descriptions never count as changes.
 */
import type { AgentConfigDefinition } from './definitions.js';

/** Behaviour-changing settings, in display order. */
export const CONFIG_FIELDS = [
  'model',
  'provider',
  'reasoning',
  'routing',
  'mockErrorRate',
  'toolsets',
  'skills',
  'memory',
  'maxTurns',
] as const;
export type ConfigField = (typeof CONFIG_FIELDS)[number];

export interface ConfigChange {
  field: ConfigField;
  baseline: unknown;
  candidate: unknown;
}

/** Each field's comparable value; lists are sorted because their order means nothing. */
const valueOf: Record<ConfigField, (config: AgentConfigDefinition) => unknown> = {
  model: (config) => config.model.id,
  provider: (config) => config.model.provider,
  reasoning: (config) => config.model.reasoning,
  routing: (config) => config.model.routing ?? null,
  mockErrorRate: (config) => config.model.mockErrorRate ?? null,
  toolsets: (config) => [...config.toolsets].sort(),
  skills: (config) => [...config.skills].sort(),
  memory: (config) => config.memory,
  maxTurns: (config) => config.maxTurns,
};

/** The fields whose values differ between two configs, with both values. */
export function configChanges(
  baseline: AgentConfigDefinition,
  candidate: AgentConfigDefinition,
): ConfigChange[] {
  return CONFIG_FIELDS.flatMap((field) => {
    const before = valueOf[field](baseline);
    const after = valueOf[field](candidate);
    return JSON.stringify(before) === JSON.stringify(after)
      ? []
      : [{ field, baseline: before, candidate: after }];
  });
}
