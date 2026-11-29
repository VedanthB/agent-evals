/**
 * The queue's SQL, against real Postgres and with no worker running, so nothing races the
 * test: claiming, lease fencing, lease expiry, and the budget stop (DESIGN.md §7).
 */
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ExperimentSnapshot } from '@agent-evals/contracts';
import type { Database } from '../src/database/database.module.js';
import { runMigrations } from '../src/database/migrate.js';
import * as schema from '../src/database/schema.js';
import { experiments, runs } from '../src/database/schema.js';
import {
  LeaseLostError,
  MAX_ATTEMPTS,
  RunStore,
  type RunCompletion,
} from '../src/worker/run-store.js';
import { createTestDatabase } from './support/test-database.js';

const passedRun: RunCompletion = {
  outcome: 'passed',
  score: 1,
  exitReason: 'completed',
  errorKind: null,
  errorMessage: null,
  finalResponse: 'ok',
  usage: null,
  costUsd: 0.25,
  costStatus: 'estimated',
  durationMs: 10,
  turns: 1,
  toolCalls: 0,
  systemPromptSha256: null,
  treatment: null,
  checks: [],
  artifacts: [],
};

describe('run store (queue SQL)', () => {
  let pool: pg.Pool;
  let db: Database;
  let store: RunStore;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    const database = await createTestDatabase();
    drop = database.drop;
    pool = new pg.Pool({ connectionString: database.url });
    db = drizzle(pool, { schema });
    await runMigrations(pool);
    store = new RunStore(db);
  });

  afterAll(async () => {
    await pool?.end();
    await drop?.();
  });

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE experiments CASCADE`);
  });

  async function experimentWithRuns(
    count: number,
    budget: Pick<
      typeof experiments.$inferInsert,
      | 'budgetUsd'
      | 'spentUsd'
      | 'estimatedRunCostUsd'
      | 'estimatedBaselineRunCostUsd'
      | 'estimatedCandidateRunCostUsd'
    > = { budgetUsd: 10 },
  ) {
    const [experiment] = await db
      .insert(experiments)
      .values({
        name: 'queue test',
        hypothesis: 'h',
        suiteId: 's',
        baselineConfigId: 'a',
        candidateConfigId: 'b',
        trialsPerTask: 1,
        snapshot: {} as ExperimentSnapshot,
        ...budget,
      })
      .returning();
    await db.insert(runs).values(
      Array.from({ length: count }, (_, i) => ({
        experimentId: experiment!.id,
        arm: i % 2 === 0 ? ('baseline' as const) : ('candidate' as const),
        taskId: `s/t${Math.floor(i / 2)}`,
        trial: 1,
        queueOrder: i,
      })),
    );
    return experiment!;
  }

  it('drains the queue without duplicate leases after concurrent claims', async () => {
    await experimentWithRuns(4);
    const claimed = await Promise.all([
      store.claim('w1'),
      store.claim('w2'),
      store.claim('w3'),
      store.claim('w4'),
      store.claim('w5'),
    ]);
    const leases = claimed.filter((run) => run !== null);
    expect(leases.length).toBeGreaterThan(0);

    // SKIP LOCKED can return null while another claim holds the experiment row.
    // The scheduler polls again, so drain the remaining runs after that lock is released.
    for (let i = leases.length; i < 4; i++) {
      const run = await store.claim('retry');
      expect(run).not.toBeNull();
      if (run) leases.push(run);
    }

    expect(leases).toHaveLength(4);
    expect(new Set(leases.map((run) => run.id)).size).toBe(4);
    expect(leases.every((run) => run.attempt === 1)).toBe(true);
    expect(await store.claim('empty')).toBeNull();
  });

  it('rejects writes from a worker whose lease was taken over', async () => {
    await experimentWithRuns(1);
    const stale = (await store.claim('w1'))!;
    // Another worker re-claims the run after the lease expired: a new token.
    await db
      .update(runs)
      .set({ leaseToken: sql`gen_random_uuid()` })
      .where(eq(runs.id, stale.id));
    await expect(
      store.appendEvents(stale, [{ seq: 1, ts: Date.now(), type: 'run.started', payload: {} }]),
    ).rejects.toBeInstanceOf(LeaseLostError);
    await expect(store.heartbeat(stale)).rejects.toBeInstanceOf(LeaseLostError);
    await expect(
      store.complete(stale, {
        outcome: 'passed',
        score: 1,
        exitReason: null,
        errorKind: null,
        errorMessage: null,
        finalResponse: null,
        usage: null,
        costUsd: 5,
        costStatus: null,
        durationMs: 1,
        turns: null,
        toolCalls: null,
        systemPromptSha256: null,
        treatment: null,
        checks: [],
        artifacts: [],
      }),
    ).rejects.toBeInstanceOf(LeaseLostError);
    const [row] = await db.select().from(runs).where(eq(runs.id, stale.id));
    expect(row).toMatchObject({ status: 'running', outcome: null });
  });

  it('returns expired leases to the queue, and gives up after the last attempt', async () => {
    await experimentWithRuns(2);
    const first = (await store.claim('w1'))!;
    const second = (await store.claim('w1'))!;
    await db.update(runs).set({ attempt: MAX_ATTEMPTS }).where(eq(runs.id, second.id));
    await db.update(runs).set({ leaseExpiresAt: sql`now() - interval '1 minute'` });
    await store.housekeep();
    const rows = Object.fromEntries((await db.select().from(runs)).map((row) => [row.id, row]));
    expect(rows[first.id]).toMatchObject({
      status: 'queued',
      errorKind: 'lease_expired',
      leaseToken: null,
    });
    expect(rows[second.id]).toMatchObject({
      status: 'finished',
      outcome: 'errored',
      errorKind: 'lease_expired',
    });
  });

  it('stops an experiment that cannot afford its next run', async () => {
    const experiment = await experimentWithRuns(3, {
      budgetUsd: 1.5,
      spentUsd: 1,
      estimatedRunCostUsd: 1,
    });
    expect(await store.claim('w1')).toBeNull();
    await store.housekeep();
    const [row] = await db.select().from(experiments).where(eq(experiments.id, experiment.id));
    expect(row?.status).toBe('stopped_budget');
    const left = await db.select().from(runs).where(eq(runs.experimentId, experiment.id));
    expect(left.every((run) => run.outcome === 'cancelled' && run.errorKind === 'budget')).toBe(
      true,
    );
  });

  it('reserves budget for runs already in flight', async () => {
    await experimentWithRuns(4, { budgetUsd: 2.5, spentUsd: 0, estimatedRunCostUsd: 1 });
    expect(await store.claim('w1')).not.toBeNull();
    expect(await store.claim('w1')).not.toBeNull();
    // Two runs in flight at $1 each: a third would exceed $2.50.
    expect(await store.claim('w1')).toBeNull();
  });

  it('stops when the remaining setup estimate exceeds the budget', async () => {
    const experiment = await experimentWithRuns(2, {
      budgetUsd: 1.5,
      estimatedRunCostUsd: 1.125,
      estimatedBaselineRunCostUsd: 0.25,
      estimatedCandidateRunCostUsd: 2,
    });
    const baseline = (await store.claim('w1'))!;
    expect(baseline.arm).toBe('baseline');
    await store.housekeep();
    expect(
      await db.query.experiments.findFirst({ where: eq(experiments.id, experiment.id) }),
    ).toMatchObject({ status: 'running' });

    await store.complete(baseline, passedRun);
    expect(await store.claim('w2')).toBeNull();
    await store.housekeep();
    expect(
      await db.query.experiments.findFirst({ where: eq(experiments.id, experiment.id) }),
    ).toMatchObject({ status: 'stopped_budget', spentUsd: 0.25 });
    expect(await db.query.runs.findMany({ where: eq(runs.experimentId, experiment.id) })).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          arm: 'candidate',
          outcome: 'cancelled',
          errorKind: 'budget',
        }),
      ]),
    );
  });

  it('reserves each running setup estimate and fits the budget exactly', async () => {
    await experimentWithRuns(4, {
      budgetUsd: 2.5,
      estimatedRunCostUsd: 1.125,
      estimatedBaselineRunCostUsd: 0.25,
      estimatedCandidateRunCostUsd: 2,
    });
    expect((await store.claim('w1'))?.arm).toBe('baseline');
    expect((await store.claim('w2'))?.arm).toBe('candidate');
    expect((await store.claim('w3'))?.arm).toBe('baseline');
    expect(await store.claim('w4')).toBeNull();
  });

  it('admits an older experiment at its exact decimal budget', async () => {
    await experimentWithRuns(1, {
      budgetUsd: 0.3,
      spentUsd: 0.2,
      estimatedRunCostUsd: 0.1,
    });
    await store.housekeep();
    expect(await store.claim('w1')).not.toBeNull();
  });

  it('finishes an experiment once no work is left', async () => {
    const experiment = await experimentWithRuns(1);
    const run = (await store.claim('w1'))!;
    await store.complete(run, {
      ...passedRun,
      artifacts: [{ kind: 'log', content: 'done' }],
    });
    await store.housekeep();
    const [row] = await db.select().from(experiments).where(eq(experiments.id, experiment.id));
    expect(row).toMatchObject({ status: 'completed', spentUsd: 0.25 });
  });

  it('charges what an abandoned attempt spent, whoever owns the run now', async () => {
    const experiment = await experimentWithRuns(3);
    const spent = async () =>
      (await db.select().from(experiments).where(eq(experiments.id, experiment.id)))[0]!.spentUsd;

    // Shutdown: the run goes back to the queue and its partial spend is charged.
    const released = (await store.claim('w1'))!;
    await store.release(released, 0.1);
    expect(await spent()).toBeCloseTo(0.1, 10);
    const [requeued] = await db.select().from(runs).where(eq(runs.id, released.id));
    expect(requeued).toMatchObject({ status: 'queued', leaseToken: null });

    // A retryable failure: requeued with backoff, spend charged.
    const failing = (await store.claim('w1'))!;
    await store.requeue(failing, 'rate_limited', 'Too many requests', 0.2);
    expect(await spent()).toBeCloseTo(0.3, 10);

    // A lost lease: the fenced writes are refused, but the money is still charged.
    const lost = (await store.claim('w1'))!;
    await db
      .update(runs)
      .set({ leaseToken: sql`gen_random_uuid()` })
      .where(eq(runs.id, lost.id));
    await expect(store.release(lost, 0.4)).rejects.toBeInstanceOf(LeaseLostError);
    expect(await spent()).toBeCloseTo(0.3, 10);
    await store.chargeAbandoned(lost, 0.4);
    expect(await spent()).toBeCloseTo(0.7, 10);
  });
});
