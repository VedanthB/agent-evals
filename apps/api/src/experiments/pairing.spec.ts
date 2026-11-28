import { describe, expect, it } from 'vitest';
import type { AgentConfigDefinition } from '@agent-evals/contracts';
import { passRatePairs, type OutcomeRow } from './pairing.js';
import { diffConfigs } from './reports.service.js';

const run = (taskId: string, arm: OutcomeRow['arm'], outcome: OutcomeRow['outcome']) => ({
  taskId,
  arm,
  outcome,
});

describe('passRatePairs', () => {
  it('pairs pass rates over judged runs and ignores errored and cancelled ones', () => {
    const pairs = passRatePairs([
      run('a', 'baseline', 'passed'),
      run('a', 'baseline', 'failed'),
      run('a', 'baseline', 'errored'),
      run('a', 'candidate', 'passed'),
      run('a', 'candidate', 'cancelled'),
    ]);
    expect(pairs).toEqual([{ taskId: 'a', baseline: 0.5, candidate: 1 }]);
  });

  it('leaves out tasks without judged runs in both arms', () => {
    const pairs = passRatePairs([
      run('a', 'baseline', 'passed'),
      run('b', 'baseline', 'passed'),
      run('b', 'candidate', 'errored'),
      run('c', 'candidate', 'failed'),
    ]);
    expect(pairs).toEqual([]);
  });

  it('returns pairs in the given task order', () => {
    const rows = [
      run('a', 'baseline', 'passed'),
      run('a', 'candidate', 'passed'),
      run('b', 'baseline', 'failed'),
      run('b', 'candidate', 'passed'),
    ];
    expect(passRatePairs(rows, ['b', 'a']).map((pair) => pair.taskId)).toEqual(['b', 'a']);
  });
});

describe('diffConfigs', () => {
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

  it('lists the fields that change behaviour, ignoring names and descriptions', () => {
    const candidate: AgentConfigDefinition = {
      ...base,
      id: 'mock-sloppy',
      name: 'Mock agent (sloppy)',
      description: 'Different words',
      model: { ...base.model, mockErrorRate: 0.4 },
      toolsets: ['file', 'terminal'],
      skills: ['agency-playbook'],
    };
    expect(diffConfigs(base, candidate)).toEqual([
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
    expect(diffConfigs(base, candidate).map((change) => change.field)).toEqual([
      'provider',
      'model',
      'mockErrorRate',
    ]);
  });
});
