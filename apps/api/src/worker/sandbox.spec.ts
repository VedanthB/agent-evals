import { chmod, mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RUNS_DIR_MODE, clearChecksFolder, createRunDirectories } from './sandbox.js';

const modeOf = async (target: string) => (await stat(target)).mode & 0o777;

describe('createRunDirectories', () => {
  let dataDir: string;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(tmpdir(), 'sandbox-'));
  });
  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it('lets slot users pass through runs/ to their own run without listing the others', async () => {
    const directories = await createRunDirectories(dataDir, 'run-1-a1');
    expect(await modeOf(path.join(dataDir, 'runs'))).toBe(RUNS_DIR_MODE);
    // The run itself is private until it is handed to the slot user.
    for (const dir of [directories.root, directories.home, directories.workspace])
      expect(await modeOf(dir)).toBe(0o700);
  });

  it('repairs a runs/ folder an earlier version created root-only', async () => {
    await mkdir(path.join(dataDir, 'runs'), { mode: 0o700 });
    await chmod(path.join(dataDir, 'runs'), 0o700);
    await createRunDirectories(dataDir, 'run-2-a1');
    expect(await modeOf(path.join(dataDir, 'runs'))).toBe(RUNS_DIR_MODE);
  });

  it('sets aside the previous checks before installing task checks', async () => {
    const directories = await createRunDirectories(dataDir, 'run-3-a1');
    const checks = path.join(directories.workspace, 'checks');
    await mkdir(checks);
    await mkdir(path.join(checks, 'agent-file'));
    await clearChecksFolder(directories.workspace);
    await expect(stat(checks)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(
      (await stat(path.join(directories.root, 'agent-checks', 'agent-file'))).isDirectory(),
    ).toBe(true);
    await clearChecksFolder(directories.workspace);
  });

  it('starts every attempt from an empty run folder', async () => {
    const first = await createRunDirectories(dataDir, 'run-3-a1');
    await mkdir(path.join(first.workspace, 'left-over'));
    const again = await createRunDirectories(dataDir, 'run-3-a1');
    await expect(stat(path.join(again.workspace, 'left-over'))).rejects.toThrow();
  });
});
