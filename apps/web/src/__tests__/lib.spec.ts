import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONFIG_FIELDS, type AgentConfigDefinition } from '@agent-evals/contracts';
import { api } from '@/lib/api';
import { compareConfigs, configFields, isIdentifier } from '@/lib/config-diff';
import { diffLines } from '@/lib/diff';
import { percent, points, reflow, seconds, tokens, usd } from '@/lib/format';
import { taskPath } from '@/lib/paths';
import { slugify } from '@/lib/slug';
import { promptTokens, usageStep } from '@/lib/usage';
import { toYaml } from '@/lib/yaml';

describe('API errors', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reports the HTTP status when a gateway returns HTML', async () => {
    vi.stubGlobal('fetch', async () => new Response('<h1>Bad gateway</h1>', { status: 502 }));
    await expect(api.get('/health')).rejects.toMatchObject({
      status: 502,
      message: 'Request failed (502)',
    });
  });

  it('keeps field errors from API validation responses', async () => {
    const errors = [{ path: 'name', message: 'Enter a name' }];
    vi.stubGlobal('fetch', async () =>
      Response.json({ message: 'Validation failed', errors }, { status: 422 }),
    );
    await expect(api.post('/experiments')).rejects.toMatchObject({
      status: 422,
      message: 'Validation failed',
      errors,
    });
  });
});

describe('format', () => {
  it('formats fractions as percentages and signed points', () => {
    expect(percent(0.6423)).toBe('64%');
    expect(points(0.2333)).toBe('+23 pts');
    expect(points(-0.07, 0, false)).toBe('−7');
    expect(points(0.001)).toBe('0 pts');
    expect(points(Number.NaN)).toBe('—');
    expect(points(null)).toBe('—');
  });

  it('rounds durations before splitting minutes and seconds', () => {
    expect(seconds(0.25)).toBe('0.25 s');
    expect(seconds(4.24)).toBe('4.2 s');
    expect(seconds(9.97)).toBe('10 s');
    expect(seconds(59.6)).toBe('1 min 0 s');
    expect(seconds(119.6)).toBe('2 min 0 s');
    expect(seconds(125)).toBe('2 min 5 s');
  });

  it('gives money precision that suits its size', () => {
    expect(usd(0)).toBe('$0.00');
    expect(usd(0.0042)).toBe('$0.0042');
    expect(usd(0.48)).toBe('$0.480');
    expect(usd(12.3)).toBe('$12.30');
  });

  it('abbreviates token counts consistently', () => {
    expect(tokens(950)).toBe('950');
    expect(tokens(14_960)).toBe('15.0k');
    expect(tokens(3_117)).toBe('3.1k');
    expect(tokens(182_000)).toBe('182k');
    expect(tokens(1_250_000)).toBe('1.25M');
  });

  it('rejoins hard-wrapped prompt lines but keeps lists, paragraphs and code', () => {
    const prompt = [
      'contacts.csv is an export merged from two systems, so some',
      'people appear more than once.',
      '',
      'Rules:',
      '- Two rows match if their emails are equal after trimming',
      '  and lower-casing.',
      '- A blank email never matches.',
      '```',
      'first_name,last_name',
      'maria,lopez',
      '```',
    ].join('\n');
    expect(reflow(prompt).split('\n')).toEqual([
      'contacts.csv is an export merged from two systems, so some people appear more than once.',
      '',
      'Rules:',
      '- Two rows match if their emails are equal after trimming and lower-casing.',
      '- A blank email never matches.',
      '```',
      'first_name,last_name',
      'maria,lopez',
      '```',
    ]);
  });
});

describe('diffLines', () => {
  it('marks removed and added lines around unchanged ones', () => {
    expect(diffLines('a\nb\nc\n', 'a\nc\nd\n')).toEqual([
      { kind: 'same', text: 'a', oldLine: 1, newLine: 1 },
      { kind: 'removed', text: 'b', oldLine: 2 },
      { kind: 'same', text: 'c', oldLine: 3, newLine: 2 },
      { kind: 'added', text: 'd', newLine: 3 },
    ]);
  });

  it('gives up on inputs too large to diff quickly', () => {
    const big = Array.from({ length: 2_500 }, (_, i) => String(i)).join('\n');
    expect(diffLines(big, `${big}\nx`)).toBeNull();
  });
});

const baseline: AgentConfigDefinition = {
  id: 'haiku-baseline',
  name: 'Haiku baseline',
  description: '',
  model: {
    provider: 'anthropic',
    id: 'claude-haiku-5-5',
    reasoning: { enabled: false },
  },
  toolsets: ['terminal', 'file'],
  skills: [],
  memory: 'off',
  maxTurns: 20,
};

describe('compareConfigs', () => {
  it('labels exactly the fields the shared diff compares, in the same order', () => {
    expect(configFields.map((field) => field.key)).toEqual([...CONFIG_FIELDS]);
  });

  it('reports exactly the settings that differ', () => {
    const candidate = { ...baseline, id: 'haiku-playbook', skills: ['agency-playbook'] };
    const changed = compareConfigs(baseline, candidate).filter((row) => row.changed);
    expect(changed.map((row) => [row.field.key, row.baseline, row.candidate])).toEqual([
      ['skills', 'None', 'agency-playbook'],
    ]);
  });

  it('ignores toolset order and treats identical configs as an A/A check', () => {
    const reordered = { ...baseline, toolsets: ['file', 'terminal'] };
    expect(compareConfigs(baseline, reordered).some((row) => row.changed)).toBe(false);
  });

  it('sets identifiers in monospace but not placeholder words', () => {
    const skills = configFields.find((field) => field.key === 'skills')!;
    expect(isIdentifier(skills, 'agency-playbook')).toBe(true);
    expect(isIdentifier(skills, 'None')).toBe(false);
    const memory = configFields.find((field) => field.key === 'memory')!;
    expect(isIdentifier(memory, 'On')).toBe(false);
  });
});

describe('toYaml', () => {
  it('writes a definition in file order with YAML-safe quoting', () => {
    expect(
      toYaml({
        maxTurns: 20,
        memory: 'off',
        model: { reasoning: { enabled: false }, id: 'mock/scripted', provider: 'mock' },
        name: 'Mock agent (careful)',
        id: 'mock-careful',
        toolsets: ['terminal', 'file'],
        skills: [],
        description: 'Free: try it',
      }),
    ).toBe(
      [
        'id: mock-careful',
        'name: Mock agent (careful)',
        'description: "Free: try it"',
        'model:',
        '  provider: mock',
        '  id: mock/scripted',
        '  reasoning:',
        '    enabled: false',
        'toolsets: [terminal, file]',
        'skills: []',
        'memory: "off"',
        'maxTurns: 20',
      ].join('\n'),
    );
  });
});

describe('slugify', () => {
  it('turns names into ids the API accepts', () => {
    expect(slugify('Haiku + agency playbook')).toBe('haiku-agency-playbook');
    expect(slugify('  Ünïcode — names!  ')).toBe('unicode-names');
  });
});

describe('taskPath', () => {
  it('builds a task page URL from its suite-qualified id', () => {
    expect(taskPath('agency-core/dedupe-contacts')).toBe(
      '/suites/agency-core/tasks/dedupe-contacts',
    );
  });
});

describe('usage', () => {
  const counts = (calls: number, input: number, read: number, write: number, output: number) => ({
    apiCalls: calls,
    inputTokens: input,
    cacheReadTokens: read,
    cacheWriteTokens: write,
    outputTokens: output,
  });

  it('counts the whole prompt, cached or not, as input', () => {
    expect(promptTokens(counts(4, 10, 24_089, 9_980, 1_761))).toBe(34_079);
  });

  it("gives one step's share of cumulative usage, with its cached part", () => {
    const first = counts(1, 4, 0, 9_980, 265);
    const second = counts(2, 6, 10_100, 9_980, 1_231);
    expect(usageStep(first, null)).toEqual({ calls: 1, input: 9_984, cached: 0, output: 265 });
    expect(usageStep(second, first)).toEqual({
      calls: 1,
      input: 10_102,
      cached: 10_100,
      output: 966,
    });
  });
});
