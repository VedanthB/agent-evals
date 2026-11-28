import { describe, expect, it } from 'vitest';
import type { RunResult } from '@agent-evals/contracts';
import { buildMockScript, seededUnit } from './mock-agent.js';
import { classifyEnding, type RunEnding } from './outcome.js';
import { createRedactor } from './redaction.js';

const usage = {
  apiCalls: 2,
  inputTokens: 10,
  outputTokens: 5,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  reasoningTokens: 0,
  totalTokens: 15,
  costUsd: 0.01,
  costStatus: 'estimated' as const,
  costSource: 'test',
};

function result(overrides: Partial<RunResult> = {}): RunResult {
  return {
    finalResponse: 'done',
    completed: true,
    failed: false,
    interrupted: false,
    exitReason: null,
    error: null,
    failureReason: null,
    failureRetryable: null,
    model: 'm',
    provider: 'p',
    usage,
    systemPromptSha256: null,
    messages: [],
    ...overrides,
  };
}

function ending(overrides: Partial<RunEnding> = {}): RunEnding {
  return {
    result: result(),
    treatment: { ok: true, skills: {}, memory: { expected: 0, found: 0, blockedEntries: 0 } },
    runnerError: null,
    protocolErrors: 0,
    exitCode: 0,
    timedOut: false,
    cancelled: false,
    ...overrides,
  };
}

describe('classifyEnding', () => {
  it.each<[string, Partial<RunEnding>, string, string | null]>([
    ['a completed run is scored', {}, 'score', null],
    [
      'hitting the turn limit is scored',
      { result: result({ completed: false, exitReason: 'budget_exhausted' }) },
      'score',
      null,
    ],
    [
      "a wall-clock timeout is scored as the agent's failure",
      { result: null, timedOut: true },
      'score',
      'timeout',
    ],
    [
      'context overflow counts against the config',
      {
        result: result({
          failed: true,
          failureReason: 'context_overflow',
          failureRetryable: false,
        }),
      },
      'score',
      'agent_error:context_overflow',
    ],
    [
      'a retryable provider failure is retried',
      { result: result({ failed: true, failureReason: 'rate_limited', failureRetryable: true }) },
      'retry',
      'provider_error',
    ],
    [
      'a Hermes storage failure is retried',
      {
        result: result({
          failed: true,
          failureReason: 'session_persistence_failed:disk',
          failureRetryable: false,
        }),
      },
      'retry',
      'hermes_error',
    ],
    [
      'a crashed runner is retried',
      { result: null, runnerError: 'boom', exitCode: 3 },
      'retry',
      'runner_failed',
    ],
    [
      'a missing treatment is an error',
      {
        treatment: {
          ok: false,
          skills: { s: false },
          memory: { expected: 0, found: 0, blockedEntries: 0 },
        },
      },
      'errored',
      'treatment_not_loaded',
    ],
    ['cancellation wins over everything', { cancelled: true, timedOut: true }, 'cancelled', null],
  ])('%s', (_name, overrides, kind, errorKind) => {
    const disposition = classifyEnding(ending(overrides));
    expect(disposition.kind).toBe(kind);
    if (errorKind !== null) expect(disposition).toMatchObject({ errorKind });
  });
});

describe('createRedactor', () => {
  it('removes the literal key and any Anthropic- or OpenRouter-shaped key, deep inside values', () => {
    const redact = createRedactor(['super-secret-value-123', undefined, 'short']);
    const output = redact({
      log: 'key=super-secret-value-123 other=sk-or-v1-abcdefghijklmnop',
      nested: [
        { text: 'keep short words', env: 'ANTHROPIC_API_KEY=sk-ant-api03-AbC_dEf-123456789' },
      ],
      count: 3,
    });
    expect(output).toEqual({
      log: 'key=[REDACTED] other=[REDACTED]',
      nested: [{ text: 'keep short words', env: 'ANTHROPIC_API_KEY=[REDACTED]' }],
      count: 3,
    });
  });
});

describe('buildMockScript', () => {
  const solution = {
    'b.txt': { encoding: 'utf8' as const, content: 'B' },
    'a.txt': { encoding: 'utf8' as const, content: 'A' },
    'img.png': { encoding: 'base64' as const, content: 'AAAA' },
  };

  it('writes every text solution file in order, then answers', () => {
    const script = buildMockScript({
      solution,
      referenceAnswer: 'All set.',
      errorRate: 0,
      seed: 's',
    });
    expect(script.steps).toEqual([
      {
        kind: 'tools',
        calls: [{ name: 'write_file', arguments: { path: 'a.txt', content: 'A' } }],
      },
      {
        kind: 'tools',
        calls: [{ name: 'write_file', arguments: { path: 'b.txt', content: 'B' } }],
      },
      { kind: 'final', content: 'All set.' },
    ]);
  });

  it('skips one file at the configured rate, the same way for the same seed', () => {
    const always = buildMockScript({
      solution,
      referenceAnswer: undefined,
      errorRate: 1,
      seed: 'seed-1',
    });
    expect(always.steps).toHaveLength(2);
    expect(
      buildMockScript({ solution, referenceAnswer: undefined, errorRate: 1, seed: 'seed-1' }),
    ).toEqual(always);
    const share =
      Array.from({ length: 2000 }, (_, i) => seededUnit(`run-${i}`)).filter((u) => u < 0.3).length /
      2000;
    expect(share).toBeGreaterThan(0.25);
    expect(share).toBeLessThan(0.35);
  });
});
