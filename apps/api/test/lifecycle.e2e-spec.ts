/**
 * End to end through the real API, the real worker and a real Postgres, with a fake agent
 * runner in place of Hermes. Run with `pnpm --filter @agent-evals/api test:e2e` while the
 * development database is up.
 */
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { CatalogService } from '../src/catalog/catalog.service.js';
import { contentHash } from '../src/catalog/file-map.js';
import { DATABASE, type Database } from '../src/database/database.module.js';
import { experiments, runs as runRows } from '../src/database/schema.js';
import { ModelsService } from '../src/models/models.service.js';
import { ResultsImportService } from '../src/reports/results-import.service.js';
import { AGENT_RUNNER } from '../src/worker/agent-runner.js';
import { WorkerModule } from '../src/worker/worker.module.js';
import { createFakeRunner, type FakeBehaviour } from './support/fake-runner.js';
import { createTestCatalog, TASK_COUNT } from './support/test-catalog.js';
import { createTestDatabase } from './support/test-database.js';

const PLANTED_KEY = 'sk-or-v1-plantedsecret0123456789';
const modelsStub = {
  list: async () => [],
  get: async () => undefined,
  estimatedRunCostUsd: async () => null,
};

/** How the fake agent behaves, by experiment name (in the prompt we only see the task). */
const behaviours = new Map<
  string,
  (taskNumber: number, attempt: number, model: string) => FakeBehaviour
>();
let currentScenario = 'default';

function taskNumber(prompt: string): number {
  return Number(/number (\d+)/.exec(prompt)?.[1] ?? 0);
}

describe('experiment lifecycle (API + worker + Postgres, fake runner)', () => {
  let api: INestApplication;
  let worker: TestingModule;
  let dropDatabase: () => Promise<void>;
  let catalogDir: string;
  let dataDir: string;
  let fake: ReturnType<typeof createFakeRunner>;

  beforeAll(async () => {
    const database = await createTestDatabase();
    dropDatabase = database.drop;
    catalogDir = await createTestCatalog();
    dataDir = await mkdtemp(path.join(tmpdir(), 'data-'));
    Object.assign(process.env, {
      DATABASE_URL: database.url,
      CATALOG_DIR: catalogDir,
      DATA_DIR: dataDir,
      WORKER_CONCURRENCY: '3',
      SANDBOX_UID_BASE: 'off',
      IMPORT_BUNDLED_RESULTS: 'false',
      HERMES_PYTHON: '/nonexistent/python',
      RUNNER_PATH: '/nonexistent/runner.py',
    });
    // A developer's shell may hold real keys; these tests must never be able to spend.
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.OPENROUTER_API_KEY;

    behaviours.set('default', (n, _attempt, model) => ({
      files: { 'answer.txt': model === 'mock/good' || n === 1 ? `${n}\n` : `${n + 100}\n` },
    }));
    behaviours.set('crash-once', (n, attempt) =>
      n === 2 && attempt === 1 ? { crash: true } : { files: { 'answer.txt': `${n}\n` } },
    );
    behaviours.set('unpaired', (n, _attempt, model) =>
      n === 2 && model === 'mock/good'
        ? { crash: true }
        : { files: { 'answer.txt': n === 2 ? 'wrong\n' : `${n}\n` } },
    );
    behaviours.set('slow', () => ({ delayMs: 60_000 }));
    behaviours.set('leaky', (n) => ({
      files: { 'answer.txt': `${n}\n` },
      toolOutput: `config dump: OPENROUTER_API_KEY=${PLANTED_KEY}`,
    }));

    fake = createFakeRunner((spec) => {
      const make = behaviours.get(currentScenario)!;
      return make(taskNumber(spec.prompt), spec.attempt, spec.model.id);
    });

    const apiModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ModelsService)
      .useValue(modelsStub)
      .compile();
    api = apiModule.createNestApplication();
    configureApp(api);
    await api.init();

    worker = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(AGENT_RUNNER)
      .useValue(fake)
      .overrideProvider(ModelsService)
      .useValue(modelsStub)
      .compile();
    await worker.init();
  }, 60_000);

  afterAll(async () => {
    await worker?.close();
    await api?.close();
    await dropDatabase?.();
    await rm(catalogDir, { recursive: true, force: true });
    await rm(dataDir, { recursive: true, force: true });
  });

  const http = () => request(api.getHttpServer());

  async function launch(scenario: string, body: Record<string, unknown> = {}) {
    currentScenario = scenario;
    const response = await http()
      .post('/api/experiments')
      .send({
        name: `${scenario} experiment`,
        hypothesis: 'The good config passes more tasks.',
        suiteId: 'numbers',
        baselineConfigId: 'fake-bad',
        candidateConfigId: 'fake-good',
        trialsPerTask: 2,
        budgetUsd: 5,
        ...body,
      });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body.id as string;
  }

  async function waitFor(id: string, statuses: string[], timeoutMs = 60_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const { body } = await http().get(`/api/experiments/${id}`);
      if (statuses.includes(body.status)) return body;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(`Experiment ${id} did not reach ${statuses.join('/')} in time`);
  }

  it('imports the catalog from disk at start-up', async () => {
    const suites = await http().get('/api/suites').expect(200);
    expect(suites.body.map((suite: { id: string }) => suite.id)).toEqual(['numbers']);
    expect(suites.body[0]).toMatchObject({ source: 'file' });
    expect(suites.body[0]).not.toHaveProperty('sourcePath');
    const suite = await http().get('/api/suites/numbers').expect(200);
    expect(suite.body.tasks).toHaveLength(TASK_COUNT);
    const index = await http().get('/api/tasks').expect(200);
    expect(index.body).toHaveLength(TASK_COUNT);
    expect(Object.keys(index.body[0]).sort()).toEqual([
      'contentHash',
      'id',
      'slug',
      'source',
      'suiteId',
      'suiteName',
      'tags',
      'title',
    ]);
    const configs = await http().get('/api/configs').expect(200);
    expect(configs.body.map((config: { id: string }) => config.id).sort()).toEqual([
      'fake-bad',
      'fake-good',
      'paid',
      'paid-openrouter',
    ]);
  });

  it('runs an experiment to completion and reports a verdict with evidence', async () => {
    const id = await launch('default');
    const finished = await waitFor(id, ['completed']);
    expect(finished.progress).toMatchObject({
      total: TASK_COUNT * 4,
      finished: TASK_COUNT * 4,
      errored: 0,
    });
    expect(finished.usesRealModel).toBe(false);

    const { body: report } = await http().get(`/api/experiments/${id}/report`).expect(200);
    expect(report.configChanges).toEqual([
      { field: 'model', baseline: 'mock/bad', candidate: 'mock/good' },
    ]);
    expect(report.arms.candidate.passRate.mean).toBe(1);
    expect(report.arms.baseline.passRate.mean).toBeCloseTo(1 / TASK_COUNT);
    expect(report.comparison.passRate.verdict).toBe('better');
    expect(report.comparison.passRate.n).toBe(TASK_COUNT);
    expect(report.tasks).toHaveLength(TASK_COUNT);
    expect(report.arms.candidate.costPerPassUsd).toBe(0);

    // A task as the experiment ran it, from the snapshot; a finished experiment can't be cancelled.
    const taskId = report.tasks[0].taskId as string;
    const { body: snapshotTask } = await http()
      .get(`/api/experiments/${id}/tasks/${taskId}`)
      .expect(200);
    expect(snapshotTask).toMatchObject({ id: taskId, suiteId: 'numbers' });
    expect(Object.keys(snapshotTask.files.fixtures).length).toBeGreaterThanOrEqual(0);
    await http().get(`/api/experiments/${id}/tasks/numbers/not-a-task`).expect(404);
    await http().post(`/api/experiments/${id}/cancel`).expect(409);

    const { body: runs } = await http().get(`/api/experiments/${id}/runs`).expect(200);
    const failed = runs.find(
      (run: { arm: string; outcome: string }) => run.arm === 'baseline' && run.outcome === 'failed',
    );
    expect(failed.failedChecks).toContain('answer-file');

    const { body: recent } = await http().get('/api/runs?outcome=failed&limit=3').expect(200);
    expect(recent).toHaveLength(3);
    for (const run of recent) {
      expect(run).toMatchObject({ outcome: 'failed', experimentId: id });
      expect(run.failedChecks.length).toBeGreaterThan(0);
    }

    const { body: detail } = await http().get(`/api/runs/${failed.id}`).expect(200);
    const answerCheck = detail.checks.find(
      (check: { checkId: string }) => check.checkId === 'answer-file',
    );
    expect(answerCheck).toMatchObject({
      passed: false,
      evidence: { path: 'answer.txt', matched: false },
    });
    expect(detail.artifacts.map((artifact: { kind: string }) => artifact.kind).sort()).toEqual([
      'log',
      'messages',
      'workspace',
    ]);

    const { body: workspace } = await http()
      .get(`/api/runs/${failed.id}/artifacts/workspace`)
      .expect(200);
    expect(Object.keys(workspace.content)).toContain('answer.txt');

    const { body: trace } = await http().get(`/api/runs/${failed.id}/events?after=0`).expect(200);
    expect(trace.events.map((event: { type: string }) => event.type)).toEqual(
      expect.arrayContaining(['run.started', 'tool.started', 'tool.finished', 'run.finished']),
    );
    const { body: later } = await http()
      .get(`/api/runs/${failed.id}/events?after=${trace.cursor}`)
      .expect(200);
    expect(trace.hasMore).toBe(false);
    expect(later).toMatchObject({ events: [], hasMore: false, status: 'finished' });

    // Malformed ids fail validation at the edge (422) instead of reaching the database.
    await http().get('/api/runs/not-a-run-id').expect(422);
    await http().get('/api/experiments/not-an-id/export').expect(422);
  }, 90_000);

  it('retries a run whose runner crashed and keeps the result of the retry', async () => {
    const id = await launch('crash-once', { trialsPerTask: 1, baselineConfigId: 'fake-good' });
    await waitFor(id, ['completed']);
    const { body: runs } = await http().get(`/api/experiments/${id}/runs`).expect(200);
    const retried = runs.filter((run: { taskId: string }) => run.taskId === 'numbers/number-2');
    expect(retried).toHaveLength(2);
    for (const run of retried) expect(run).toMatchObject({ attempt: 2, outcome: 'passed' });
  }, 90_000);

  it('retries only errored runs whose setup fits the remaining budget', async () => {
    const id = await launch('default', {
      taskIds: ['numbers/number-1'],
      trialsPerTask: 1,
      budgetUsd: 1.5,
    });
    await waitFor(id, ['completed']);
    const db = api.get<Database>(DATABASE);
    // Prepare the result of two infrastructure failures with different model estimates.
    // Keep mock configs and the fake runner so even a successful retry stays offline.
    await db.transaction(async (tx) => {
      await tx
        .update(experiments)
        .set({
          spentUsd: 0.25,
          estimatedRunCostUsd: 1.125,
          estimatedBaselineRunCostUsd: 0.25,
          estimatedCandidateRunCostUsd: 2,
        })
        .where(eq(experiments.id, id));
      await tx
        .update(runRows)
        .set({ outcome: 'errored', score: null })
        .where(eq(runRows.experimentId, id));
    });

    await http().post(`/api/experiments/${id}/retry-errored`).expect(200);
    await waitFor(id, ['completed']);
    const { body: runs } = await http().get(`/api/experiments/${id}/runs`).expect(200);
    expect(runs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ arm: 'baseline', outcome: 'passed', attempt: 2 }),
        expect.objectContaining({ arm: 'candidate', outcome: 'errored', attempt: 1 }),
      ]),
    );
    await http().post(`/api/experiments/${id}/retry-errored`).expect(409);
  }, 30_000);

  it('reports both pass rates on the tasks with a judged result from each setup', async () => {
    const id = await launch('unpaired', { trialsPerTask: 1 });
    const finished = await waitFor(id, ['completed']);
    expect(finished.progress.errored).toBe(1);

    const { body: report } = await http().get(`/api/experiments/${id}/report`).expect(200);
    expect(report.comparison.passRate).toMatchObject({ n: TASK_COUNT - 1, meanDifference: 0 });
    expect(report.arms.baseline.passRate).toMatchObject({ n: TASK_COUNT - 1, mean: 1 });
    expect(report.arms.candidate.passRate).toMatchObject({ n: TASK_COUNT - 1, mean: 1 });
    expect(report.arms.baseline.runs.judged).toBe(TASK_COUNT);
    expect(report.arms.candidate.runs.errored).toBe(1);
  }, 90_000);

  it('imports a missing paid result into a populated workspace only once', async () => {
    const localId = await launch('default', {
      taskIds: ['numbers/number-1'],
      trialsPerTask: 1,
    });
    await waitFor(localId, ['completed']);
    const resultDir = path.join(catalogDir, 'results');
    await mkdir(resultDir);
    await copyFile(
      new URL('../../../results/e2-memory.json', import.meta.url),
      path.join(resultDir, 'e2-memory.json'),
    );

    const importer = api.get(ResultsImportService);
    expect(await importer.importBundled()).toBe(1);
    expect(await importer.importBundled()).toBe(0);
    const { body: imported } = await http()
      .get('/api/experiments/94feae33-a3c5-4d90-8dfb-b84a2e739708/report')
      .expect(200);
    expect(imported.experiment).toMatchObject({
      usesRealModel: true,
      progress: { finished: 60 },
    });
    expect(imported.comparison.passRate.meanDifference).toBeCloseTo(0.567);
    await http().get(`/api/experiments/${localId}`).expect(200);
  }, 60_000);

  it('cancels running and queued runs on request', async () => {
    const id = await launch('slow');
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      const { body } = await http().get(`/api/experiments/${id}`);
      if (body.progress.running > 0) break;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    await http().post(`/api/experiments/${id}/cancel`).expect(200);
    const cancelled = await waitFor(id, ['cancelled'], 60_000);
    expect(cancelled.progress.cancelled).toBe(TASK_COUNT * 4);
  }, 90_000);

  it('never stores or exports a planted API key', async () => {
    const id = await launch('leaky', { trialsPerTask: 1 });
    await waitFor(id, ['completed']);
    const { body: bundle } = await http().get(`/api/experiments/${id}/export`).expect(200);
    const text = JSON.stringify(bundle);
    expect(text).not.toContain(PLANTED_KEY);
    expect(text).toContain('[REDACTED]');
  }, 90_000);

  it.each([
    ['paid', 'ANTHROPIC_API_KEY'],
    ['paid-openrouter', 'OPENROUTER_API_KEY'],
  ])('refuses %s models when no key for their provider is configured', async (config, key) => {
    const response = await http().post('/api/experiments').send({
      name: 'paid',
      hypothesis: 'h',
      suiteId: 'numbers',
      baselineConfigId: 'fake-good',
      candidateConfigId: config,
      trialsPerTask: 1,
      budgetUsd: 1,
    });
    expect(response.status).toBe(422);
    expect(response.body.message).toContain(key);
  });

  it('still estimates a paid experiment without a key, and says why it cannot start', async () => {
    const response = await http().post('/api/experiments/estimate').send({
      name: 'paid',
      hypothesis: 'h',
      suiteId: 'numbers',
      baselineConfigId: 'fake-good',
      candidateConfigId: 'paid',
      trialsPerTask: 1,
      budgetUsd: 1,
    });
    expect(response.status).toBe(200);
    expect(response.body.blocker).toContain('ANTHROPIC_API_KEY');
    expect(response.body.runs).toBe(response.body.tasks * 2); // one trial per task, two configs
  });

  it('rejects invalid input with field-level errors', async () => {
    const response = await http().post('/api/experiments').send({ name: '', trialsPerTask: 99 });
    expect(response.status).toBe(422);
    expect(response.body.errors.map((error: { path: string }) => error.path)).toEqual(
      expect.arrayContaining(['name', 'trialsPerTask', 'suiteId']),
    );
  });

  it('generates stable, distinct setup IDs for simultaneous creates with the same name', async () => {
    const draft = {
      name: 'Duplicate name',
      model: { provider: 'mock', id: 'mock/good', reasoning: { enabled: false } },
      toolsets: ['file'],
    };
    const results = await Promise.all(
      [1, 2].map(() => http().post('/api/configs').send(draft).expect(201)),
    );
    const ids = results.map(({ body }) => body.id as string);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) {
      expect(id).toMatch(/^[a-f0-9-]{36}$/);
      await http()
        .get(`/api/configs/${id}`)
        .expect(200)
        .expect(({ body }) =>
          expect(body).toMatchObject({ id, name: draft.name, definition: { id } }),
        );
    }
  });

  it('preserves a browser-authored setup when a repository file uses its ID', async () => {
    const definition = {
      id: 'local-setup',
      name: 'Local setup',
      model: { provider: 'mock', id: 'mock/good', reasoning: { enabled: false } },
      toolsets: ['file'],
    };
    const results = await Promise.all(
      [1, 2].map(() => http().post('/api/configs').send(definition)),
    );
    expect(
      results.map(({ status }) => status).sort((a, b) => a - b),
      JSON.stringify(results.map(({ body }) => body)),
    ).toEqual([201, 409]);
    await writeFile(
      path.join(catalogDir, 'configs', 'local-setup.yaml'),
      JSON.stringify({ ...definition, name: 'Repository setup' }),
    );
    await api.get(CatalogService).syncFromDisk();
    await http()
      .get('/api/configs/local-setup')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ name: definition.name, source: 'ui' });
      });
  });

  it('generates distinct task IDs for concurrent creates and grades the frozen task', async () => {
    const draft = {
      suiteId: 'numbers',
      title: 'Count imported rows',
      prompt: 'Write number 2 to answer.txt, followed by a newline.',
      input: { name: 'sample.csv', content: 'source,count\nsearch,2\n' },
      check: { type: 'file-text', path: 'answer.txt', expected: '2\n' },
    };
    await http()
      .post('/api/tasks')
      .send({ ...draft, input: { ...draft.input, name: '../sample.csv' } })
      .expect(422);
    await http()
      .post('/api/tasks')
      .send({ ...draft, check: { ...draft.check, path: 'sample.csv' } })
      .expect(422);

    const create = () => http().post('/api/tasks').send(draft).expect(201);
    const [first, second] = await Promise.all([create(), create()]);
    const taskId = String(first.body.id);
    expect(taskId).toBe(`numbers/${first.body.slug}`);
    expect(second.body.id).toBe(`numbers/${second.body.slug}`);
    expect(taskId).not.toBe(second.body.id);
    await api.get(CatalogService).syncFromDisk();
    await http().get(`/api/tasks/${second.body.id}`).expect(200);
    const { body: task } = await http().get(`/api/tasks/${taskId}`).expect(200);
    expect(task).toMatchObject({
      id: taskId,
      source: 'ui',
      files: { fixtures: { 'sample.csv': { encoding: 'utf8', content: draft.input.content } } },
    });

    const id = await launch('default', { taskIds: [taskId], trialsPerTask: 1 });
    await waitFor(id, ['completed']);
    const { body: runs } = await http().get(`/api/experiments/${id}/runs`).expect(200);
    expect(runs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ taskId, arm: 'baseline', outcome: 'failed' }),
        expect.objectContaining({ taskId, arm: 'candidate', outcome: 'passed' }),
      ]),
    );
    const { body: snapshot } = await http()
      .get(`/api/experiments/${id}/tasks/${taskId}`)
      .expect(200);
    expect(snapshot).toMatchObject({
      definition: task.definition,
      files: task.files,
      contentHash: task.contentHash,
    });
    expect(snapshot).not.toHaveProperty('source');
  }, 90_000);

  it('keeps a browser-authored suite and freezes its Hermes memory for each run', async () => {
    const draft = {
      id: 'client-numbers',
      name: 'Client numbers',
      description: 'Check a client-specific number.',
      memory: ['Acme reports two active seats.'],
    };
    await http()
      .post('/api/suites')
      .send({ ...draft, id: 'new-task' })
      .expect(422);
    await http()
      .post('/api/suites')
      .send({ ...draft, memory: ['a'.repeat(1100), 'b'.repeat(1100)] })
      .expect(422);
    const creations = await Promise.all([1, 2].map(() => http().post('/api/suites').send(draft)));
    expect(creations.map(({ status }) => status).sort((a, b) => a - b)).toEqual([201, 409]);
    const created = creations.find(({ status }) => status === 201)!.body;
    expect(created).toMatchObject({
      id: draft.id,
      source: 'ui',
      taskCount: 0,
      definition: {
        defaults: { timeoutSeconds: 300 },
        scenario: { memory: draft.memory, userProfile: [] },
      },
    });
    await api.get(CatalogService).syncFromDisk();
    await http()
      .get(`/api/suites/${draft.id}`)
      .expect(200)
      .expect({ ...created, tasks: [] });

    const taskId = 'number-2';
    const task = await http()
      .post('/api/tasks')
      .send({
        suiteId: draft.id,
        id: taskId,
        title: 'Count client seats',
        prompt: 'Write number 2 to answer.txt.',
        check: { type: 'file-text', path: 'answer.txt', expected: '2\n' },
      })
      .expect(201);
    const diskSuite = path.join(catalogDir, 'suites', draft.id);
    const diskTask = path.join(diskSuite, 'tasks', 'file-only');
    await mkdir(diskTask, { recursive: true });
    await writeFile(
      path.join(diskSuite, 'suite.yaml'),
      JSON.stringify({ id: draft.id, name: 'From disk', description: 'Conflicting suite.' }),
    );
    await writeFile(
      path.join(diskTask, 'task.yaml'),
      JSON.stringify({ ...task.body.definition, id: 'file-only' }),
    );
    await api.get(CatalogService).syncFromDisk();
    const { body: suite } = await http().get(`/api/suites/${draft.id}`).expect(200);
    expect(suite).toMatchObject({ ...created, taskCount: 1 });
    expect(suite.tasks.map((task: { id: string }) => task.id)).toEqual([`${draft.id}/${taskId}`]);

    const { body: config } = await http().get('/api/configs/fake-good').expect(200);
    const memoryConfigId = 'fake-good-memory';
    await http()
      .post('/api/configs')
      .send({ ...config.definition, id: memoryConfigId, memory: 'on' })
      .expect(201);
    const previousRuns = fake.started.length;
    const experimentId = await launch('default', {
      suiteId: draft.id,
      candidateConfigId: memoryConfigId,
      trialsPerTask: 1,
    });
    const finished = await waitFor(experimentId, ['completed']);
    expect(finished.progress).toMatchObject({ total: 2, finished: 2, passed: 1, failed: 1 });
    const { body: definition } = await http()
      .get(`/api/experiments/${experimentId}/definition`)
      .expect(200);
    expect(definition.suite).toEqual({
      definition: created.definition,
      contentHash: contentHash({
        definition: created.definition,
        tasks: [task.body.contentHash],
      }),
    });
    expect(fake.started.slice(previousRuns)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          memoryEnabled: false,
          treatment: expect.objectContaining({ memorySnippets: [] }),
        }),
        expect.objectContaining({
          memoryEnabled: true,
          treatment: expect.objectContaining({ memorySnippets: draft.memory }),
        }),
      ]),
    );
  }, 90_000);
});
