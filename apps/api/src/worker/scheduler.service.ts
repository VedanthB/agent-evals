import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { ExperimentSnapshot } from '@agent-evals/contracts';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import type pg from 'pg';
import { DATABASE, PG_POOL, type Database } from '../database/database.module.js';
import { runMigrations } from '../database/migrate.js';
import { startMockModelServer, type MockModelServer } from '../mock-model/mock-model-server.js';
import { ModelsService } from '../models/models.service.js';
import { AGENT_RUNNER, hermesAgentRunner, type AgentRunner } from './agent-runner.js';
import { RunExecutor } from './run-executor.js';
import { RunStore } from './run-store.js';
import { createSimulatedRunner } from './simulated-runner.js';
import { SlotPool } from './sandbox.js';

const POLL_MS = 1_000;
const HOUSEKEEPING_MS = 3_000;
const SHUTDOWN_GRACE_MS = 20_000;
const SNAPSHOT_CACHE_SIZE = 8;

/**
 * The worker loop: fills free slots with queued runs, runs housekeeping, and on shutdown
 * stops claiming and hands unfinished runs back to the queue.
 */
@Injectable()
export class SchedulerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(SchedulerService.name);
  private readonly store: RunStore;
  private readonly slots: SlotPool;
  private readonly shutdown = new AbortController();
  private readonly active = new Set<Promise<void>>();
  private readonly snapshots = new Map<string, Promise<ExperimentSnapshot>>();
  private mock: MockModelServer | null = null;
  private executor: RunExecutor | null = null;
  private loop: Promise<void> | null = null;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(AGENT_RUNNER) private readonly runner: AgentRunner,
    private readonly models: ModelsService,
  ) {
    this.store = new RunStore(db);
    this.slots = new SlotPool(config.WORKER_CONCURRENCY, config.SANDBOX_UID_BASE);
  }

  async onApplicationBootstrap(): Promise<void> {
    await runMigrations(this.pool);
    this.mock = await startMockModelServer({
      host: '127.0.0.1',
      port: this.config.MOCK_MODEL_PORT,
    });
    // Tests inject their own runner; only the default is swapped for the simulated one.
    const simulated = this.config.AGENT_RUNNER === 'simulated' && this.runner === hermesAgentRunner;
    const runner = simulated ? createSimulatedRunner(() => this.mock!) : this.runner;
    this.executor = new RunExecutor({
      config: this.config,
      store: this.store,
      runner,
      mock: this.mock,
      models: this.models,
      snapshot: (id) => this.snapshotFor(id),
    });
    this.logger.log(
      `Worker ${this.config.WORKER_ID} started: ${this.config.WORKER_CONCURRENCY} slots, ` +
        `sandbox users ${this.config.SANDBOX_UID_BASE === 'off' ? 'off' : `from uid ${this.config.SANDBOX_UID_BASE}`}, ` +
        `runner ${simulated ? 'simulated (development only)' : 'Hermes'}`,
    );
    this.loop = this.run();
  }

  async onApplicationShutdown(): Promise<void> {
    this.shutdown.abort();
    await Promise.race([
      Promise.allSettled([this.loop, ...this.active]),
      new Promise((resolve) => setTimeout(resolve, SHUTDOWN_GRACE_MS)),
    ]);
    await this.mock?.close();
  }

  /**
   * Experiment snapshots never change, so each is read once per process. The cache keeps the
   * most recently used few, since a worker only ever runs a handful of experiments at a time.
   */
  private snapshotFor(experimentId: string): Promise<ExperimentSnapshot> {
    let snapshot = this.snapshots.get(experimentId);
    if (snapshot) {
      this.snapshots.delete(experimentId); // re-insert: Map order doubles as recency
    } else {
      snapshot = this.store.experimentSnapshot(experimentId);
      snapshot.catch(() => this.snapshots.delete(experimentId));
    }
    this.snapshots.set(experimentId, snapshot);
    if (this.snapshots.size > SNAPSHOT_CACHE_SIZE) {
      const oldest = this.snapshots.keys().next().value;
      if (oldest !== undefined) this.snapshots.delete(oldest);
    }
    return snapshot;
  }

  private async run(): Promise<void> {
    let lastHousekeeping = 0;
    while (!this.shutdown.signal.aborted) {
      try {
        if (Date.now() - lastHousekeeping >= HOUSEKEEPING_MS) {
          await this.store.housekeep();
          lastHousekeeping = Date.now();
        }
        while (this.slots.available > 0 && !this.shutdown.signal.aborted) {
          const claimed = await this.store.claim(this.config.WORKER_ID);
          if (!claimed) break;
          const slot = await this.slots.acquire();
          const work = this.executor!.execute(claimed, slot, this.shutdown.signal)
            .catch((error: unknown) => this.logger.error(`Run ${claimed.id}: ${String(error)}`))
            .finally(() => {
              this.slots.release(slot);
              this.active.delete(work);
            });
          this.active.add(work);
        }
      } catch (error) {
        this.logger.error(`Scheduler iteration failed: ${String(error)}`);
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }

  /** For tests: resolves once nothing is running. */
  async idle(): Promise<void> {
    while (this.active.size > 0) await Promise.allSettled(this.active);
  }
}
