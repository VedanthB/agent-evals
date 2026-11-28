/**
 * Executes one claimed run from sandbox to stored result (DESIGN.md §4, flow steps 3–4).
 * Every write goes through the fenced {@link RunStore}; if the lease is lost midway, the
 * executor stops and leaves the run to whichever worker now owns it.
 */
import { Logger } from '@nestjs/common';
import path from 'node:path';
import {
  RUNNER_PROTOCOL_VERSION,
  type AgentConfigDefinition,
  type ExperimentSnapshot,
  type RunResult,
  type RunSpec,
  type TreatmentCheck,
  type Usage,
} from '@agent-evals/contracts';
import type { AppConfig } from '../config/app-config.js';
import { readFileMap, writeFileMap } from '../catalog/file-map.js';
import type { MockModelServer } from '../mock-model/mock-model-server.js';
import type { ModelsService } from '../models/models.service.js';
import { writeHermesHome } from '../runner/hermes-home.js';
import type { RunnerStreamItem } from '../runner/hermes-runner.js';
import { SCORER_VERSION, scoreRun, type ScoringResult } from '../scoring/checks.js';
import { runCommand } from '../scoring/command.js';
import type { AgentRunner } from './agent-runner.js';
import { buildMockScript } from './mock-agent.js';
import { classifyEnding } from './outcome.js';
import { createRedactor } from './redaction.js';
import {
  LeaseLostError,
  MAX_ATTEMPTS,
  HEARTBEAT_MS,
  type ClaimedRun,
  type RunStore,
  type StoredEvent,
} from './run-store.js';
import {
  clearChecksFolder,
  createRunDirectories,
  handOver,
  killSlotProcesses,
  removeRunDirectories,
  type Slot,
} from './sandbox.js';

const EVENT_FLUSH_MS = 500;
const EVENT_FLUSH_SIZE = 50;
const SNAPSHOT_LIMITS = { maxFileBytes: 512 * 1024, maxTotalBytes: 2 * 1024 * 1024 };
/** Memory entries are checked by their opening words; enough to be unique, short enough to survive formatting. */
const MEMORY_SNIPPET_LENGTH = 40;

export interface ExecutorDeps {
  config: AppConfig;
  store: RunStore;
  runner: AgentRunner;
  mock: MockModelServer;
  models: ModelsService;
  snapshot: (experimentId: string) => Promise<ExperimentSnapshot>;
}

interface ModelTarget {
  baseUrl: string;
  apiKey: string;
  mockKey?: string;
}

/** What an attempt has spent so far, so every way it can end charges it. */
interface SpendTracker {
  usage: Usage | null;
}

/**
 * Renews a run's lease for the whole attempt (setup, agent and checks: a slow check can take as
 * long as the lease) and tells listeners when the experiment is cancelled or the lease is lost.
 */
class LeaseKeeper {
  cancelRequested = false;
  lost = false;
  private readonly listeners = new Set<() => void>();
  private readonly timer: NodeJS.Timeout;

  constructor(store: RunStore, run: ClaimedRun) {
    this.timer = setInterval(() => {
      store
        .heartbeat(run)
        .then(({ cancelRequested }) => {
          if (cancelRequested && !this.cancelRequested) {
            this.cancelRequested = true;
            this.notify();
          }
        })
        .catch((error: unknown) => {
          if (error instanceof LeaseLostError && !this.lost) {
            this.lost = true;
            this.notify();
          }
        });
    }, HEARTBEAT_MS);
  }

  /** Calls `listener` on a cancel request or a lost lease; returns a function that stops it. */
  onInterrupt(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  stop(): void {
    clearInterval(this.timer);
    this.listeners.clear();
  }

  private notify() {
    for (const listener of this.listeners) listener();
  }
}

export class RunExecutor {
  private readonly logger = new Logger(RunExecutor.name);
  private readonly redact;

  constructor(private readonly deps: ExecutorDeps) {
    this.redact = createRedactor([deps.config.OPENROUTER_API_KEY]);
  }

  /** Runs the claimed attempt in `slot`. `shutdown` aborts it and returns it to the queue. */
  async execute(run: ClaimedRun, slot: Slot, shutdown: AbortSignal): Promise<void> {
    const startedAt = Date.now();
    const snapshot = await this.deps.snapshot(run.experimentId);
    const task = snapshot.tasks.find((candidate) => candidate.id === run.taskId);
    if (!task)
      throw new Error(`Run ${run.id} refers to task ${run.taskId}, missing from its snapshot`);
    const configDef = snapshot.configs[run.arm].definition;
    const scenario = snapshot.suite.definition.scenario;
    const memoryOn = configDef.memory === 'on';
    // One line when a run starts and one when it ends: `docker compose logs -f worker` is a
    // live view of an experiment.
    const retry = run.attempt > 1 ? `, attempt ${run.attempt}` : '';
    const label = `Run ${run.id} (${run.taskId}, ${run.arm}, trial ${run.trial}${retry})`;
    this.logger.log(`${label} started on slot ${slot.index} with ${configDef.id}`);

    const directories = await createRunDirectories(
      this.deps.config.DATA_DIR,
      `${run.id}-a${run.attempt}`,
    );
    let target: ModelTarget | null = null;
    const lease = new LeaseKeeper(this.deps.store, run);
    const spent: SpendTracker = { usage: null };
    try {
      await writeFileMap(directories.workspace, task.files.fixtures);
      await writeHermesHome(directories.home, {
        memoryEnabled: memoryOn,
        memory: { agent: scenario.memory, user: scenario.userProfile },
        skills: configDef.skills.map((id) => {
          const skill = snapshot.skills.find((candidate) => candidate.id === id);
          if (!skill) throw new Error(`Skill ${id} is missing from the experiment snapshot`);
          return {
            category: skill.category,
            name: skill.id,
            files: Object.fromEntries(
              Object.entries(skill.files).map(([file, stored]) => [file, stored.content]),
            ),
          };
        }),
      });
      await handOver(directories, slot);

      target = this.modelTarget(
        run,
        configDef,
        task.files.solution,
        task.definition.referenceAnswer,
      );
      if (!target) {
        await this.deps.store.complete(
          run,
          this.erroredCompletion(
            startedAt,
            'missing_api_key',
            'This config uses OpenRouter and no OPENROUTER_API_KEY is configured.',
          ),
        );
        return;
      }

      const maxTurns = task.definition.limits.maxTurns ?? configDef.maxTurns;
      const timeoutSeconds =
        task.definition.limits.timeoutSeconds ?? snapshot.suite.definition.defaults.timeoutSeconds;
      const spec: RunSpec = {
        protocolVersion: RUNNER_PROTOCOL_VERSION,
        runId: run.id,
        attempt: run.attempt,
        prompt: task.definition.prompt,
        model: {
          id: configDef.model.id,
          baseUrl: target.baseUrl,
          apiKey: target.apiKey,
          reasoning: configDef.model.reasoning,
          ...(configDef.model.routing?.order
            ? { providersOrder: configDef.model.routing.order }
            : {}),
          ...(configDef.model.routing?.allowed
            ? { providersAllowed: configDef.model.routing.allowed }
            : {}),
        },
        toolsets: [...new Set([...configDef.toolsets, ...(memoryOn ? ['memory'] : [])])],
        maxIterations: maxTurns,
        memoryEnabled: memoryOn,
        treatment: {
          skills: configDef.skills,
          memorySnippets: memoryOn
            ? scenario.memory.map((entry) => entry.slice(0, MEMORY_SNIPPET_LENGTH))
            : [],
        },
      };

      const outcome = await this.runAgent(
        run,
        spec,
        slot,
        directories,
        timeoutSeconds * 1000,
        shutdown,
        lease,
        spent,
      );
      if (outcome === 'released') {
        await this.deps.store.release(run, await this.spentUsd(configDef, spent.usage));
        return;
      }
      await killSlotProcesses(slot);

      const workspace = await readFileMap(directories.workspace, SNAPSHOT_LIMITS, {
        lenient: true,
      }).catch((error: unknown) => ({
        _snapshot_error: { encoding: 'utf8' as const, content: String(error) },
      }));
      const disposition = classifyEnding(outcome.ending);
      const usage = outcome.usage;
      const cost = await this.costOf(configDef, usage);
      // Everything stored is redacted: the agent may have echoed a secret into a reply, a
      // tool result (kept in the transcript) or a file it wrote.
      const artifacts = [
        { kind: 'workspace' as const, content: this.redact(workspace) },
        { kind: 'messages' as const, content: this.redact(outcome.ending.result?.messages ?? []) },
        { kind: 'log' as const, content: this.redact(outcome.log) },
      ];
      const common = {
        finalResponse: this.redact(outcome.ending.result?.finalResponse ?? null),
        usage,
        costUsd: cost.usd,
        costStatus: cost.status,
        durationMs: Date.now() - startedAt,
        turns: usage?.apiCalls ?? null,
        toolCalls: outcome.toolCalls,
        systemPromptSha256: outcome.ending.result?.systemPromptSha256 ?? null,
        treatment: outcome.ending.treatment,
      };

      const took = `${((Date.now() - startedAt) / 1000).toFixed(1)} s`;
      if (disposition.kind === 'cancelled') {
        this.logger.log(`${label} cancelled after ${took}`);
        await this.deps.store.complete(run, {
          ...common,
          outcome: 'cancelled',
          score: null,
          exitReason: 'cancelled',
          errorKind: null,
          errorMessage: null,
          checks: [],
          artifacts,
        });
        return;
      }
      if (disposition.kind === 'retry' && run.attempt < MAX_ATTEMPTS) {
        this.logger.warn(`${label} hit ${disposition.errorKind}; queued for another attempt`);
        await this.deps.store.requeue(
          run,
          disposition.errorKind,
          this.redact(disposition.message),
          cost.usd,
        );
        return;
      }
      if (disposition.kind === 'retry' || disposition.kind === 'errored') {
        this.logger.warn(`${label} errored after ${took}: ${disposition.errorKind}`);
        await this.deps.store.complete(run, {
          ...common,
          outcome: 'errored',
          score: null,
          exitReason: null,
          errorKind: disposition.errorKind,
          errorMessage: this.redact(disposition.message),
          checks: [],
          artifacts,
        });
        return;
      }

      const scored = await this.score(
        task.definition,
        task.files,
        directories.workspace,
        slot,
        outcome.ending.result,
      );
      const failed = scored.checks.filter((check) => !check.passed).map((check) => check.checkId);
      const spend = cost.usd === null ? 'cost unknown' : `$${cost.usd.toFixed(4)}`;
      const calls = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
      this.logger.log(
        `${label} ${scored.passed ? 'passed' : 'failed'} in ${took}: ` +
          `score ${Math.round(scored.score * 100)}%, ${calls(usage?.apiCalls ?? 0, 'model call')}, ` +
          `${calls(outcome.toolCalls, 'tool call')}, ${spend}` +
          (failed.length ? `; failed ${failed.join(', ')}` : ''),
      );
      await this.deps.store.complete(run, {
        ...common,
        outcome: scored.passed ? 'passed' : 'failed',
        score: scored.score,
        exitReason: disposition.exitReason,
        errorKind: disposition.errorKind,
        errorMessage: null,
        checks: scored.checks.map((check) => ({
          ...check,
          evidence: this.redact(check.evidence),
          scorerVersion: SCORER_VERSION,
        })),
        artifacts,
      });
    } catch (error) {
      // Whatever went wrong, the money the agent already spent is charged exactly once: each
      // store write below charges in the same transaction that would have charged on success,
      // and that transaction rolled back if it is what threw.
      const abandonedCost = await this.spentUsd(configDef, spent.usage);
      if (error instanceof LeaseLostError) {
        this.logger.warn(`Run ${run.id}: ${error.message}; another worker owns it now`);
        await this.deps.store.chargeAbandoned(run, abandonedCost);
        return;
      }
      this.logger.error(`Run ${run.id} failed in the worker: ${String(error)}`);
      const message = this.redact(error instanceof Error ? error.message : String(error));
      try {
        if (run.attempt < MAX_ATTEMPTS)
          await this.deps.store.requeue(run, 'worker_error', message, abandonedCost);
        else
          await this.deps.store.complete(run, {
            ...this.erroredCompletion(startedAt, 'worker_error', message),
            costUsd: abandonedCost,
          });
      } catch (inner) {
        if (!(inner instanceof LeaseLostError)) throw inner;
        await this.deps.store.chargeAbandoned(run, abandonedCost);
      }
    } finally {
      lease.stop();
      if (target?.mockKey) this.deps.mock.unregister(target.mockKey);
      await killSlotProcesses(slot);
      await removeRunDirectories(directories).catch(() => undefined);
    }
  }

  private modelTarget(
    run: ClaimedRun,
    configDef: AgentConfigDefinition,
    solution: ExperimentSnapshot['tasks'][number]['files']['solution'],
    referenceAnswer: string | undefined,
  ): ModelTarget | null {
    if (configDef.model.provider === 'mock') {
      const mockKey = `${run.id}-a${run.attempt}`;
      this.deps.mock.register(
        mockKey,
        buildMockScript({
          solution,
          referenceAnswer,
          errorRate: configDef.model.mockErrorRate ?? 0,
          // Seeded by cell and attempt, so a rerun of the experiment repeats exactly. The
          // arm is part of the seed so an A/A experiment draws two independent samples.
          seed: `${run.arm}:${configDef.id}:${run.taskId}:${run.trial}:${run.attempt}`,
        }),
      );
      return { baseUrl: this.deps.mock.baseUrlFor(mockKey), apiKey: 'mock', mockKey };
    }
    if (!this.deps.config.OPENROUTER_API_KEY) return null;
    return {
      baseUrl: this.deps.config.OPENROUTER_BASE_URL,
      apiKey: this.deps.config.OPENROUTER_API_KEY,
    };
  }

  /** Starts the runner, streams and stores its events, and keeps the lease alive. */
  private async runAgent(
    run: ClaimedRun,
    spec: RunSpec,
    slot: Slot,
    directories: { home: string; workspace: string },
    timeoutMs: number,
    shutdown: AbortSignal,
    lease: LeaseKeeper,
    spent: SpendTracker,
  ) {
    const handle = this.deps.runner.start(spec, {
      pythonPath: this.deps.config.HERMES_PYTHON,
      runnerPath: this.deps.config.RUNNER_PATH,
      hermesHome: directories.home,
      workspaceDir: directories.workspace,
      timeoutMs,
      ...(slot.uid !== undefined ? { uid: slot.uid, gid: slot.gid } : {}),
      env: { HOME: path.join(directories.home, 'home') },
    });

    let released = false;
    const onShutdown = () => {
      released = true;
      handle.cancel();
    };
    shutdown.addEventListener('abort', onShutdown, { once: true });
    const stopListening = lease.onInterrupt(() => handle.cancel());
    // A cancel request or a lost lease may have arrived during setup.
    if (lease.cancelRequested || lease.lost) handle.cancel();

    let buffer: StoredEvent[] = [];
    let lastFlush = Date.now();
    const flush = async () => {
      const batch = buffer;
      buffer = [];
      lastFlush = Date.now();
      await this.deps.store.appendEvents(run, batch);
    };

    let result: RunResult | null = null;
    let treatment: TreatmentCheck | null = null;
    let usage: Usage | null = null;
    let runnerError: string | null = null;
    let protocolErrors = 0;
    let toolCalls = 0;
    let syntheticSeq = 1_000_000;

    try {
      for await (const item of handle.events as AsyncIterable<RunnerStreamItem>) {
        if (item.type === 'runner.protocol_error') {
          protocolErrors += 1;
          buffer.push({
            seq: syntheticSeq++,
            ts: Date.now(),
            type: item.type,
            payload: this.redact({ ...item }),
          });
        } else {
          if (item.type === 'run.finished') {
            result = item.result;
            usage = item.result.usage;
            spent.usage = usage;
          } else if (item.type === 'model.call') {
            usage = item.usage;
            spent.usage = usage;
          } else if (item.type === 'treatment.checked') treatment = item.check;
          else if (item.type === 'runner.error') runnerError = item.message;
          else if (item.type === 'tool.started') toolCalls += 1;
          const { seq, ts, type, ...payload } = item;
          // The full message list is stored once as an artifact, not inside the trace.
          const stored =
            type === 'run.finished'
              ? { ...payload, result: { ...item.result, messages: undefined } }
              : payload;
          buffer.push({ seq, ts, type, payload: this.redact(stored as Record<string, unknown>) });
        }
        if (buffer.length >= EVENT_FLUSH_SIZE || Date.now() - lastFlush >= EVENT_FLUSH_MS)
          await flush();
      }
      await flush();
    } catch (error) {
      handle.cancel();
      throw error;
    } finally {
      stopListening();
      shutdown.removeEventListener('abort', onShutdown);
    }

    const exit = await handle.exit;
    if (lease.lost) throw new LeaseLostError(run.id);
    if (released) return 'released' as const;
    return {
      ending: {
        result,
        treatment,
        runnerError,
        protocolErrors,
        exitCode: exit.exitCode,
        timedOut: exit.timedOut,
        cancelled: lease.cancelRequested || exit.cancelled,
      },
      usage,
      toolCalls,
      log: exit.log,
    };
  }

  private async score(
    task: ExperimentSnapshot['tasks'][number]['definition'],
    files: ExperimentSnapshot['tasks'][number]['files'],
    workspace: string,
    slot: Slot,
    result: RunResult | null,
  ): Promise<ScoringResult> {
    await clearChecksFolder(workspace);
    await writeFileMap(path.join(workspace, 'checks'), files.checks);
    if (slot.uid !== undefined)
      await handOver({ root: workspace, home: workspace, workspace }, slot);
    return scoreRun({
      task,
      fixtures: files.fixtures,
      workspaceDir: workspace,
      finalResponse: result?.finalResponse ?? null,
      messages: result?.messages ?? [],
      runCommand: (command, timeoutMs) =>
        runCommand({
          command,
          cwd: workspace,
          timeoutMs,
          ...(slot.uid !== undefined ? { uid: slot.uid, gid: slot.gid } : {}),
        }),
    });
  }

  /** Hermes's cost when it has one; otherwise tokens priced from the model list, marked estimated. */
  private async costOf(
    configDef: AgentConfigDefinition,
    usage: Usage | null,
  ): Promise<{ usd: number | null; status: string | null }> {
    if (configDef.model.provider === 'mock') return { usd: 0, status: 'included' };
    if (!usage) return { usd: null, status: null };
    if (usage.costUsd !== null && usage.costStatus !== 'unknown')
      return { usd: usage.costUsd, status: usage.costStatus };
    const model = await this.deps.models.get(configDef.model.id);
    if (!model) return { usd: null, status: 'unknown' };
    const usd =
      (usage.inputTokens * model.pricing.inputPerMillion +
        usage.cacheReadTokens * model.pricing.cacheReadPerMillion +
        usage.outputTokens * model.pricing.outputPerMillion) /
      1e6;
    return { usd, status: 'estimated' };
  }

  /** The cost of what an attempt spent, or null when unknown; never throws. */
  private async spentUsd(configDef: AgentConfigDefinition, usage: Usage | null) {
    try {
      return (await this.costOf(configDef, usage)).usd;
    } catch {
      return null;
    }
  }

  private erroredCompletion(startedAt: number, errorKind: string, message: string) {
    return {
      outcome: 'errored' as const,
      score: null,
      exitReason: null,
      errorKind,
      errorMessage: message,
      finalResponse: null,
      usage: null,
      costUsd: null,
      costStatus: null,
      durationMs: Date.now() - startedAt,
      turns: null,
      toolCalls: null,
      systemPromptSha256: null,
      treatment: null,
      checks: [],
      artifacts: [],
    };
  }
}
