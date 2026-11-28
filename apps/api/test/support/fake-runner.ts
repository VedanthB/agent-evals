/**
 * A stand-in for the Hermes runner: it writes files into the workspace and emits the
 * events a real run would, so the worker can be tested end to end without Hermes.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { RunSpec, RunnerEvent, Usage } from '@agent-evals/contracts';
import type { AgentRunner } from '../../src/worker/agent-runner.js';
import { AsyncQueue } from '../../src/runner/async-queue.js';
import type { RunnerExit, RunnerStreamItem } from '../../src/runner/hermes-runner.js';

export interface FakeBehaviour {
  /** Files to write into the workspace, relative path to content. */
  files?: Record<string, string>;
  finalResponse?: string;
  /** Text returned by the fake tool call, e.g. to plant a secret. */
  toolOutput?: string;
  /** End like a crashed runner: no `run.finished`, exit code 3. */
  crash?: boolean;
  /** Wait this long before finishing (for cancellation tests). */
  delayMs?: number;
  costUsd?: number;
}

export type FakeScript = (spec: RunSpec, workspaceDir: string) => FakeBehaviour;

/** `Omit` applied to each member of a union, so each event keeps its own fields. */
type EventWithoutStamp = RunnerEvent extends infer Event
  ? Event extends RunnerEvent
    ? Omit<Event, 'seq' | 'ts'>
    : never
  : never;

export function createFakeRunner(script: FakeScript): AgentRunner & { started: RunSpec[] } {
  const started: RunSpec[] = [];
  return {
    started,
    start(spec, options) {
      started.push(spec);
      const queue = new AsyncQueue<RunnerStreamItem>();
      const behaviour = script(spec, options.workspaceDir);
      let cancelled = false;
      let wake: (() => void) | null = null;
      let seq = 0;
      const emit = (event: EventWithoutStamp) =>
        queue.push({ ...event, seq: ++seq, ts: Date.now() } as RunnerEvent);
      const usage = (calls: number): Usage => ({
        apiCalls: calls,
        inputTokens: 1000 * calls,
        outputTokens: 100 * calls,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        reasoningTokens: 0,
        totalTokens: 1100 * calls,
        costUsd: behaviour.costUsd ?? 0.001,
        costStatus: 'estimated',
        costSource: 'fake',
      });

      const exit = (async (): Promise<RunnerExit> => {
        emit({ type: 'run.started', hermes: { version: 'fake', commit: 'fake' }, pid: 1 });
        emit({
          type: 'treatment.checked',
          check: { ok: true, skills: {}, memory: { expected: 0, found: 0, blockedEntries: 0 } },
        });
        if (behaviour.delayMs) {
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, behaviour.delayMs);
            wake = () => {
              clearTimeout(timer);
              resolve();
            };
          });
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
        if (behaviour.crash) {
          emit({ type: 'runner.error', message: 'ImportError: simulated crash', detail: null });
          queue.close();
          return {
            exitCode: 3,
            signal: null,
            timedOut: false,
            cancelled: false,
            log: 'crash',
            logTruncated: false,
          };
        }
        const messages: Record<string, unknown>[] = [{ role: 'user', content: spec.prompt }];
        for (const [file, content] of Object.entries(behaviour.files ?? {})) {
          const target = path.join(options.workspaceDir, file);
          await mkdir(path.dirname(target), { recursive: true });
          await writeFile(target, content);
          const callId = `call-${file}`;
          emit({ type: 'tool.started', callId, name: 'write_file', args: { path: file } });
          emit({
            type: 'tool.finished',
            callId,
            name: 'write_file',
            result: behaviour.toolOutput ?? `wrote ${file}`,
            truncatedBytes: 0,
          });
          messages.push(
            {
              role: 'assistant',
              content: null,
              tool_calls: [
                {
                  id: callId,
                  type: 'function',
                  function: {
                    name: 'write_file',
                    arguments: JSON.stringify({ path: file, content }),
                  },
                },
              ],
            },
            {
              role: 'tool',
              tool_call_id: callId,
              content: behaviour.toolOutput ?? `wrote ${file}`,
            },
          );
        }
        emit({ type: 'model.call', usage: usage(1) });
        messages.push({ role: 'assistant', content: behaviour.finalResponse ?? 'Done.' });
        emit({
          type: 'run.finished',
          result: {
            finalResponse: behaviour.finalResponse ?? 'Done.',
            completed: true,
            failed: false,
            interrupted: false,
            exitReason: null,
            error: null,
            failureReason: null,
            failureRetryable: null,
            model: spec.model.id,
            provider: 'fake',
            usage: usage(2),
            systemPromptSha256: 'a'.repeat(64),
            messages,
          },
        });
        queue.close();
        return {
          exitCode: 0,
          signal: null,
          timedOut: false,
          cancelled: false,
          log: behaviour.toolOutput ?? 'ok',
          logTruncated: false,
        };
      })();

      return {
        pid: 1,
        events: queue,
        exit,
        cancel: () => {
          cancelled = true;
          wake?.();
        },
      };
    },
  };
}
