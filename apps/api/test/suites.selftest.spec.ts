/**
 * Task self-test (DESIGN.md §6.4), for every task in `suites/`, using the real check
 * engine and no model at all:
 * - the fixtures plus the reference solution pass every required check;
 * - the untouched fixtures fail at least one required check;
 * - CRM follow-up decoys preserve the inputs and fail the result check.
 */
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FileMap } from '@agent-evals/contracts';
import { loadCatalog, type LoadedTask } from '../src/catalog/catalog-loader.js';
import { readFileMap, writeFileMap } from '../src/catalog/file-map.js';
import { checksTimeLimitSeconds, scoreRun } from '../src/scoring/checks.js';

const CATALOG_DIR = path.resolve(import.meta.dirname, '../../..');
const catalog = await loadCatalog(CATALOG_DIR);
const tasks: LoadedTask[] = catalog.suites.flatMap((suite) => suite.tasks);
const CRM_FAMILIES = [
  'family-contacts',
  'family-reconciliation',
  'family-scheduling',
  'family-reporting',
] as const;

function isCrmFollowup(task: LoadedTask): boolean {
  const suite = task.id.split('/')[0];
  return suite === 'crm-operations' || suite === 'crm-operations-pilot';
}

/** The transcript a correct agent might leave: one write_file call per solution file. */
function referenceMessages(solution: FileMap): Record<string, unknown>[] {
  return Object.entries(solution).map(([file, stored], index) => ({
    role: 'assistant',
    content: null,
    tool_calls: [
      {
        id: `ref-${index}`,
        type: 'function',
        function: {
          name: 'write_file',
          arguments: JSON.stringify({ path: file, content: stored.content }),
        },
      },
    ],
  }));
}

describe('sample suites', () => {
  let scratch: string;

  beforeAll(async () => {
    scratch = await mkdtemp(path.join(tmpdir(), 'selftest-'));
  });
  afterAll(async () => {
    await rm(scratch, { recursive: true, force: true });
  });

  async function workspaceFor(
    task: LoadedTask,
    label: string,
    withSolution: boolean,
  ): Promise<string> {
    const dir = path.join(scratch, task.id.replace('/', '__'), label);
    await mkdir(dir, { recursive: true });
    await writeFileMap(dir, task.files.fixtures);
    if (withSolution) await writeFileMap(dir, task.files.solution);
    await writeFileMap(path.join(dir, 'checks'), task.files.checks);
    return dir;
  }

  it('has suites to test', () => {
    expect(tasks.length).toBeGreaterThan(0);
  });

  it.each([
    ['crm-operations', 10],
    ['crm-operations-pilot', 1],
  ] as const)('has the registered mix of workflow families in %s', (id, perFamily) => {
    const suite = catalog.suites.find((entry) => entry.definition.id === id);
    expect(suite?.tasks).toHaveLength(CRM_FAMILIES.length * perFamily);
    for (const family of CRM_FAMILIES) {
      expect(suite?.tasks.filter((task) => task.definition.tags.includes(family))).toHaveLength(
        perFamily,
      );
    }
  });

  describe.each(tasks.map((task) => [task.id, task] as const))('%s', (_id, task) => {
    // Checks run real commands; on a busy machine they need their own limits, not the
    // test runner's five seconds. The extra ten seconds covers writing the workspace.
    const timeoutMs = (checksTimeLimitSeconds(task.definition) + 10) * 1000;

    it(
      'passes every required check with the reference solution',
      async () => {
        const result = await scoreRun({
          task: task.definition,
          fixtures: task.files.fixtures,
          workspaceDir: await workspaceFor(task, 'solution', true),
          finalResponse: task.definition.referenceAnswer ?? null,
          messages: referenceMessages(task.files.solution),
        });
        const failedRequired = result.checks.filter((check) => check.required && !check.passed);
        expect(
          failedRequired.map((check) => ({ id: check.checkId, evidence: check.evidence })),
        ).toEqual([]);
        // Optional checks may only fail when they look for behaviour a file-only reference
        // cannot show, such as loading a skill.
        const failedOptional = result.checks.filter(
          (check) => !check.required && !check.passed && check.type !== 'trajectory',
        );
        expect(failedOptional.map((check) => check.checkId)).toEqual([]);
      },
      timeoutMs,
    );

    it(
      'fails at least one required check with the untouched fixtures',
      async () => {
        const result = await scoreRun({
          task: task.definition,
          fixtures: task.files.fixtures,
          workspaceDir: await workspaceFor(task, 'fixtures', false),
          finalResponse: null,
          messages: [],
        });
        expect(result.passed).toBe(false);
      },
      timeoutMs,
    );

    if (isCrmFollowup(task)) {
      it(
        'rejects the supplied incorrect output with the inputs intact',
        async () => {
          const dir = await workspaceFor(task, 'decoy', false);
          const decoy = await readFileMap(
            path.join(
              CATALOG_DIR,
              'suites',
              path.posix.dirname(task.id),
              'tasks',
              task.definition.id,
              'decoy',
            ),
          );
          expect(Object.keys(decoy)).toEqual(['result.json']);
          await writeFileMap(dir, decoy);
          const result = await scoreRun({
            task: task.definition,
            fixtures: task.files.fixtures,
            workspaceDir: dir,
            finalResponse: task.definition.referenceAnswer ?? null,
            messages: [],
          });
          const failed = result.checks.filter((check) => check.required && !check.passed);
          expect(failed.map((check) => check.checkId)).toEqual(['result-correct']);
        },
        timeoutMs,
      );
    }
  });
});
