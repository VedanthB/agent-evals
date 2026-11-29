/**
 * Per-slot sandbox (DESIGN.md §5). Each concurrency slot has its own operating-system
 * user, so an agent can read neither the platform (`/app`, root-only) nor another run's
 * directory. With `SANDBOX_UID_BASE=off` (development outside the image) runs use the
 * worker's own user and only the directory layout applies.
 */
import { execFile } from 'node:child_process';
import { chmod, mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface Slot {
  index: number;
  /** Undefined when sandbox users are off. */
  uid?: number;
  gid?: number;
}

export interface RunDirectories {
  root: string;
  home: string;
  workspace: string;
}

/** Hands out concurrency slots; `acquire` waits until one is free. */
export class SlotPool {
  private readonly free: Slot[];
  private readonly waiters: ((slot: Slot) => void)[] = [];

  constructor(size: number, uidBase: number | 'off') {
    this.free = Array.from({ length: size }, (_, index) =>
      uidBase === 'off' ? { index } : { index, uid: uidBase + index, gid: uidBase + index },
    );
  }

  get available(): number {
    return this.free.length;
  }

  acquire(): Promise<Slot> {
    const slot = this.free.shift();
    if (slot) return Promise.resolve(slot);
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  release(slot: Slot): void {
    const waiter = this.waiters.shift();
    if (waiter) waiter(slot);
    else this.free.push(slot);
  }
}

/** `runs/`: anyone may pass through to a run they own; only root may list it. */
export const RUNS_DIR_MODE = 0o711;

export async function createRunDirectories(
  dataDir: string,
  runKey: string,
): Promise<RunDirectories> {
  // Slot users must pass through `runs/` to reach their own run, but must not list the others:
  // execute without read (0711). A recursive mkdir with mode 0700 used to create it root-only,
  // which locked every slot user out of its own run; chmod on each call also repairs a volume
  // created that way.
  const runs = path.join(dataDir, 'runs');
  await mkdir(runs, { recursive: true });
  await chmod(runs, RUNS_DIR_MODE);
  const root = path.join(runs, runKey);
  await rm(root, { recursive: true, force: true });
  const home = path.join(root, 'home');
  const workspace = path.join(root, 'workspace');
  await mkdir(root, { mode: 0o700 });
  await mkdir(home, { mode: 0o700 });
  await mkdir(workspace, { mode: 0o700 });
  return { root, home, workspace };
}

export async function giveSlotOwnership(slot: Slot, ...directories: string[]): Promise<void> {
  if (slot.uid === undefined || slot.gid === undefined) return;
  await execFileAsync('chown', ['-hR', `${slot.uid}:${slot.gid}`, ...directories]);
}

/** Keeps the run parent worker-owned while giving the slot its private workspace and home. */
export async function handOver(directories: RunDirectories, slot: Slot): Promise<void> {
  if (slot.uid === undefined || slot.gid === undefined) return;
  await giveSlotOwnership(slot, directories.home, directories.workspace);
  await execFileAsync('chgrp', [String(slot.gid), directories.root]);
  await chmod(directories.root, 0o710);
}

/** Kills every process the slot user still has, including anything the agent left behind. */
export async function killSlotProcesses(slot: Slot): Promise<void> {
  if (slot.uid === undefined) return;
  try {
    await execFileAsync('pkill', ['-KILL', '-U', String(slot.uid)]);
  } catch {
    // pkill exits 1 when nothing matched.
  }
}

/**
 * Moves an agent-created `checks/` folder out of the way, so the task's own check scripts
 * can be copied in without mixing the two.
 */
export async function clearChecksFolder(workspace: string): Promise<void> {
  try {
    await rename(
      path.join(workspace, 'checks'),
      path.join(path.dirname(workspace), 'agent-checks'),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

export async function removeRunDirectories(directories: RunDirectories): Promise<void> {
  await rm(directories.root, { recursive: true, force: true });
}
