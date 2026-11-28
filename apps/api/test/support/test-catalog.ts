/**
 * A small catalog on disk for integration tests: one suite of numbered tasks, each asking
 * for `answer.txt` containing its number, plus configs for the fake runner.
 */
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { stringify } from 'yaml';

export const TASK_COUNT = 6;

export async function createTestCatalog(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'catalog-'));
  const suiteDir = path.join(root, 'suites', 'numbers');
  await mkdir(suiteDir, { recursive: true });
  await writeFile(
    path.join(suiteDir, 'suite.yaml'),
    stringify({
      id: 'numbers',
      name: 'Numbers',
      description: 'Write a number to a file.',
      defaults: { timeoutSeconds: 30 },
    }),
  );
  for (let i = 1; i <= TASK_COUNT; i += 1) {
    const taskDir = path.join(suiteDir, 'tasks', `number-${i}`);
    await mkdir(path.join(taskDir, 'fixtures'), { recursive: true });
    await mkdir(path.join(taskDir, 'solution'), { recursive: true });
    await writeFile(path.join(taskDir, 'fixtures', 'README.md'), `Write ${i} to answer.txt.\n`);
    await writeFile(path.join(taskDir, 'solution', 'answer.txt'), `${i}\n`);
    await writeFile(
      path.join(taskDir, 'task.yaml'),
      stringify({
        id: `number-${i}`,
        title: `Write ${i}`,
        tags: ['test'],
        prompt: `Write the number ${i} to answer.txt.`,
        checks: [
          { id: 'answer-file', type: 'file-regex', path: 'answer.txt', pattern: `^${i}\\s*$` },
          {
            id: 'used-write',
            type: 'trajectory',
            require: [{ tool: 'write_file' }],
            required: false,
          },
        ],
        referenceAnswer: `Wrote ${i}.`,
      }),
    );
  }
  const configsDir = path.join(root, 'configs');
  await mkdir(configsDir, { recursive: true });
  const config = (id: string, provider: 'mock' | 'anthropic' | 'openrouter', model: string) => ({
    id,
    name: id,
    model: { provider, id: model, reasoning: { enabled: false } },
    toolsets: ['terminal', 'file'],
  });
  await writeFile(
    path.join(configsDir, 'fake-good.yaml'),
    stringify(config('fake-good', 'mock', 'mock/good')),
  );
  await writeFile(
    path.join(configsDir, 'fake-bad.yaml'),
    stringify(config('fake-bad', 'mock', 'mock/bad')),
  );
  await writeFile(
    path.join(configsDir, 'paid.yaml'),
    stringify(config('paid', 'anthropic', 'claude-haiku-5-5')),
  );
  await writeFile(
    path.join(configsDir, 'paid-openrouter.yaml'),
    stringify(config('paid-openrouter', 'openrouter', 'anthropic/claude-haiku-5.5')),
  );
  return root;
}
