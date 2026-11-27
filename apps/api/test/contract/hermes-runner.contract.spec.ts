/**
 * Contract test: the real `hermes_runner.py` and the real Hermes, driven by the scripted
 * mock model. It runs only where Hermes is installed (the app image sets HERMES_PYTHON),
 * and it fails before any money is spent if a Hermes upgrade breaks the runner protocol.
 */
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RUNNER_PROTOCOL_VERSION, type RunSpec, type RunnerEvent } from '@agent-evals/contracts';
import {
  MOCK_MODEL_ID,
  startMockModelServer,
  type MockModelServer,
  type MockScript,
} from '../../src/mock-model/mock-model-server.js';
import { writeHermesHome } from '../../src/runner/hermes-home.js';
import {
  startRunner,
  type RunnerExit,
  type RunnerStreamItem,
} from '../../src/runner/hermes-runner.js';

const pythonPath = process.env.HERMES_PYTHON ?? '';
const runnerPath =
  process.env.AGENT_EVALS_RUNNER ??
  path.resolve(import.meta.dirname, '../../../../runner/hermes_runner.py');
const hermesAvailable = pythonPath !== '' && existsSync(pythonPath) && existsSync(runnerPath);

const SKILL = {
  category: 'agency',
  name: 'contract-skill',
  files: {
    'SKILL.md': [
      '---',
      'name: contract-skill',
      'description: Fixture skill used only by the runner contract test.',
      '---',
      '',
      '# Contract skill',
      '',
      'Use this skill when a test asks for it.',
      '',
    ].join('\n'),
  },
};
const MEMORY_FACT = 'The client salon opens at 9am on weekdays.';

interface RunOutcome {
  events: RunnerEvent[];
  protocolErrors: RunnerStreamItem[];
  exit: RunnerExit;
  workspaceDir: string;
}

describe.skipIf(!hermesAvailable)('hermes runner contract (real Hermes, mock model)', () => {
  let mock: MockModelServer;
  let scratch: string;

  beforeAll(async () => {
    mock = await startMockModelServer();
    scratch = await mkdtemp(path.join(tmpdir(), 'runner-contract-'));
  });

  afterAll(async () => {
    await mock.close();
    await rm(scratch, { recursive: true, force: true });
  });

  async function runScripted(
    runId: string,
    script: MockScript,
    overrides: Partial<RunSpec> = {},
    timeoutMs = 120_000,
  ): Promise<RunOutcome> {
    const runDir = path.join(scratch, runId);
    const hermesHome = path.join(runDir, 'home');
    const workspaceDir = path.join(runDir, 'workspace');
    await mkdir(hermesHome, { recursive: true });
    await mkdir(workspaceDir, { recursive: true });
    await writeHermesHome(hermesHome, {
      memoryEnabled: true,
      memory: { agent: [MEMORY_FACT], user: [] },
      skills: [SKILL],
    });
    mock.register(runId, script);

    const spec: RunSpec = {
      protocolVersion: RUNNER_PROTOCOL_VERSION,
      runId,
      attempt: 1,
      prompt: 'Create hello.txt containing a greeting, then show its contents.',
      model: {
        id: MOCK_MODEL_ID,
        baseUrl: mock.baseUrlFor(runId),
        apiKey: 'mock-key',
        reasoning: null,
      },
      toolsets: ['terminal', 'file', 'todo', 'skills', 'memory'],
      maxIterations: 8,
      memoryEnabled: true,
      treatment: { skills: ['contract-skill'], memorySnippets: [MEMORY_FACT] },
      ...overrides,
    };

    const handle = startRunner(spec, {
      pythonPath,
      runnerPath,
      hermesHome,
      workspaceDir,
      timeoutMs,
    });
    const events: RunnerEvent[] = [];
    const protocolErrors: RunnerStreamItem[] = [];
    for await (const item of handle.events) {
      if (item.type === 'runner.protocol_error') protocolErrors.push(item);
      else events.push(item);
    }
    const exit = await handle.exit;
    mock.unregister(runId);
    return { events, protocolErrors, exit, workspaceDir };
  }

  const ofType = <T extends RunnerEvent['type']>(events: RunnerEvent[], type: T) =>
    events.filter((event): event is Extract<RunnerEvent, { type: T }> => event.type === type);

  it('streams a complete, ordered trace for a scripted tool-using run', async () => {
    const { events, protocolErrors, exit, workspaceDir } = await runScripted('contract-happy', {
      steps: [
        {
          kind: 'tools',
          calls: [
            {
              name: 'write_file',
              arguments: { path: 'hello.txt', content: 'hello from the mock model\n' },
            },
          ],
        },
        { kind: 'tools', calls: [{ name: 'terminal', arguments: { command: 'cat hello.txt' } }] },
        { kind: 'final', content: 'All done.' },
      ],
    });

    expect(protocolErrors, exit.log).toEqual([]);
    expect(exit.exitCode, exit.log).toBe(0);
    expect(events.map((event) => event.seq)).toEqual(events.map((_, index) => index + 1));

    const [started] = ofType(events, 'run.started');
    expect(started?.hermes.version).toBe('0.23.4');

    const [treatment] = ofType(events, 'treatment.checked');
    expect(treatment?.check).toEqual({
      ok: true,
      skills: { 'contract-skill': true },
      memory: { expected: 1, found: 1, blockedEntries: 0 },
    });

    expect(ofType(events, 'tool.started').map((event) => event.name)).toEqual([
      'write_file',
      'terminal',
    ]);
    const terminalResult = ofType(events, 'tool.finished').find(
      (event) => event.name === 'terminal',
    );
    expect(terminalResult?.result).toContain('hello from the mock model');

    const [finished] = ofType(events, 'run.finished');
    expect(finished?.result.completed).toBe(true);
    expect(finished?.result.failed).toBe(false);
    expect(finished?.result.finalResponse).toBe('All done.');
    expect(finished?.result.usage.apiCalls).toBeGreaterThanOrEqual(3);
    expect(finished?.result.usage.inputTokens).toBeGreaterThan(0);
    expect(finished?.result.systemPromptSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(finished?.result.messages.some((message) => message.role === 'tool')).toBe(true);

    await expect(readFile(path.join(workspaceDir, 'hello.txt'), 'utf8')).resolves.toBe(
      'hello from the mock model\n',
    );
  }, 180_000);

  it('reports a treatment that did not reach the model and stops early', async () => {
    const { events, exit } = await runScripted(
      'contract-treatment',
      { steps: [{ kind: 'final', content: 'Should not matter.' }] },
      { treatment: { skills: ['skill-that-is-not-installed'], memorySnippets: [] } },
    );

    expect(exit.exitCode, exit.log).toBe(0);
    const [treatment] = ofType(events, 'treatment.checked');
    expect(treatment?.check.ok).toBe(false);
    expect(treatment?.check.skills).toEqual({ 'skill-that-is-not-installed': false });
  }, 180_000);

  it('kills the runner when the wall-clock limit passes', async () => {
    const startedAt = Date.now();
    const { exit } = await runScripted(
      'contract-timeout',
      {
        steps: [
          { kind: 'tools', calls: [{ name: 'terminal', arguments: { command: 'sleep 120' } }] },
        ],
      },
      {},
      5_000,
    );

    expect(exit.timedOut).toBe(true);
    expect(Date.now() - startedAt).toBeLessThan(30_000);
  }, 60_000);
});
