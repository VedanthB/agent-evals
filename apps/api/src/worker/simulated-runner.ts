/**
 * A development-only agent runner that plays a mock config's script without Hermes: it
 * writes the files the scripted agent would write and emits the events a real run would.
 * Use it to work on the platform outside the app image (`AGENT_RUNNER=simulated`). It
 * refuses real models, and the contract test is what proves the real Hermes path.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { RunSpec, RunnerEvent, Usage } from '@agent-evals/contracts';
import type { MockModelServer } from '../mock-model/mock-model-server.js';
import { AsyncQueue } from '../runner/async-queue.js';
import type {
  RunnerExit,
  RunnerHandle,
  RunnerProcessOptions,
  RunnerStreamItem,
} from '../runner/hermes-runner.js';
import type { AgentRunner } from './agent-runner.js';

const STEP_DELAY_MS = 400;

type EventWithoutStamp = RunnerEvent extends infer Event
  ? Event extends RunnerEvent
    ? Omit<Event, 'seq' | 'ts'>
    : never
  : never;

function mockKeyFrom(baseUrl: string): string | null {
  return /\/runs\/([^/]+)\/v1$/.exec(baseUrl)?.[1] ?? null;
}

export function createSimulatedRunner(mock: () => MockModelServer): AgentRunner {
  return {
    start(spec: RunSpec, options: RunnerProcessOptions): RunnerHandle {
      const queue = new AsyncQueue<RunnerStreamItem>();
      let cancelled = false;
      let seq = 0;
      const emit = (event: EventWithoutStamp) =>
        queue.push({ ...event, seq: ++seq, ts: Date.now() } as RunnerEvent);
      const usage = (calls: number): Usage => ({
        apiCalls: calls,
        inputTokens: 9_000 * calls,
        outputTokens: 350 * calls,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        reasoningTokens: 0,
        totalTokens: 9_350 * calls,
        costUsd: 0,
        costStatus: 'included',
        costSource: 'simulated',
      });
      const pause = () =>
        new Promise((resolve) =>
          setTimeout(resolve, STEP_DELAY_MS + Math.random() * STEP_DELAY_MS),
        );

      const exit = (async (): Promise<RunnerExit> => {
        const key = mockKeyFrom(spec.model.baseUrl);
        const script = key ? mock().scriptFor(key) : undefined;
        if (!script) {
          emit({
            type: 'runner.error',
            message: 'The simulated runner only plays mock configs.',
            detail: null,
          });
          queue.close();
          return {
            exitCode: 2,
            signal: null,
            timedOut: false,
            cancelled: false,
            log: 'no mock script',
            logTruncated: false,
          };
        }
        emit({
          type: 'run.started',
          hermes: { version: 'simulated', commit: 'simulated' },
          pid: process.pid,
        });
        emit({
          type: 'treatment.checked',
          check: {
            ok: true,
            skills: Object.fromEntries(spec.treatment.skills.map((skill) => [skill, true])),
            memory: {
              expected: spec.treatment.memorySnippets.length,
              found: spec.treatment.memorySnippets.length,
              blockedEntries: 0,
            },
          },
        });
        const messages: Record<string, unknown>[] = [{ role: 'user', content: spec.prompt }];
        let calls = 0;
        for (const step of script.steps) {
          if (cancelled) break;
          await pause();
          calls += 1;
          emit({ type: 'model.call', usage: usage(calls) });
          if (step.kind === 'final') {
            messages.push({ role: 'assistant', content: step.content });
            break;
          }
          for (const [index, call] of step.calls.entries()) {
            const callId = `sim-${calls}-${index}`;
            const filePath = typeof call.arguments.path === 'string' ? call.arguments.path : '';
            emit({ type: 'tool.started', callId, name: call.name, args: { path: filePath } });
            if (call.name === 'write_file' && filePath) {
              const target = path.resolve(options.workspaceDir, filePath);
              if (target.startsWith(options.workspaceDir + path.sep)) {
                await mkdir(path.dirname(target), { recursive: true });
                const content = call.arguments.content;
                await writeFile(target, typeof content === 'string' ? content : '');
              }
            }
            const result = JSON.stringify({ success: true, path: filePath });
            emit({ type: 'tool.finished', callId, name: call.name, result, truncatedBytes: 0 });
            messages.push(
              {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: callId,
                    type: 'function',
                    function: { name: call.name, arguments: JSON.stringify(call.arguments) },
                  },
                ],
              },
              { role: 'tool', tool_call_id: callId, content: result },
            );
          }
        }
        if (cancelled) {
          queue.close();
          return {
            exitCode: null,
            signal: 'SIGTERM',
            timedOut: false,
            cancelled: true,
            log: 'cancelled',
            logTruncated: false,
          };
        }
        const last = messages.at(-1);
        const final =
          last?.role === 'assistant' && typeof last.content === 'string' ? last.content : 'Done.';
        emit({
          type: 'run.finished',
          result: {
            finalResponse: final,
            completed: true,
            failed: false,
            interrupted: false,
            exitReason: null,
            error: null,
            failureReason: null,
            failureRetryable: null,
            model: spec.model.id,
            provider: 'simulated',
            usage: usage(calls),
            systemPromptSha256: null,
            messages,
          },
        });
        queue.close();
        return {
          exitCode: 0,
          signal: null,
          timedOut: false,
          cancelled: false,
          log: 'simulated run',
          logTruncated: false,
        };
      })();

      return {
        pid: process.pid,
        events: queue,
        exit,
        cancel: () => {
          cancelled = true;
        },
      };
    },
  };
}
