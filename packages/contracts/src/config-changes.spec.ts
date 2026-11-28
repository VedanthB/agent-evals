import { describe, expect, it } from 'vitest';
import { configChanges } from './config-changes.js';
import type { AgentConfigDefinition } from './definitions.js';

describe('configChanges', () => {
  const base: AgentConfigDefinition = {
    id: 'mock-careful',
    name: 'Mock agent (careful)',
    description: '',
    model: {
      provider: 'mock',
      id: 'mock/scripted',
      reasoning: { enabled: false },
      mockErrorRate: 0.05,
    },
    toolsets: ['terminal', 'file'],
    skills: [],
    memory: 'off',
    maxTurns: 20,
  };

  it('lists the fields that change behaviour, ignoring names, descriptions and list order', () => {
    const candidate: AgentConfigDefinition = {
      ...base,
      id: 'mock-sloppy',
      name: 'Mock agent (sloppy)',
      description: 'Different words',
      model: { ...base.model, mockErrorRate: 0.4 },
      toolsets: ['file', 'terminal'],
      skills: ['agency-playbook'],
    };
    expect(configChanges(base, candidate)).toEqual([
      { field: 'mockErrorRate', baseline: 0.05, candidate: 0.4 },
      { field: 'skills', baseline: [], candidate: ['agency-playbook'] },
    ]);
  });

  it('reports a provider and model change', () => {
    const candidate: AgentConfigDefinition = {
      ...base,
      model: {
        provider: 'openrouter',
        id: 'anthropic/claude-haiku-5.5',
        reasoning: { enabled: false },
      },
    };
    expect(configChanges(base, candidate).map((change) => change.field)).toEqual([
      'model',
      'provider',
      'mockErrorRate',
    ]);
  });

  it('finds nothing to report for an A/A comparison', () => {
    expect(configChanges(base, { ...base })).toEqual([]);
  });
});
