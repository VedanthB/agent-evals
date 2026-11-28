/**
 * Reading folders into {@link FileMap}s and writing them back out. Used for task fixtures,
 * checks and solutions, for skill folders, and for snapshots of a run's final workspace.
 */
import { createHash } from 'node:crypto';
import { lstat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FileMap, StoredFile } from '@agent-evals/contracts';

export interface FileMapLimits {
  /** Largest single file accepted, in bytes. */
  maxFileBytes: number;
  /** Largest total accepted, in bytes. */
  maxTotalBytes: number;
}

export const DEFINITION_LIMITS: FileMapLimits = {
  maxFileBytes: 1024 * 1024,
  maxTotalBytes: 8 * 1024 * 1024,
};

export class FileMapLimitError extends Error {}

/** True when the bytes are valid UTF-8 text without NUL bytes. */
function isText(bytes: Buffer): boolean {
  if (bytes.includes(0)) return false;
  return Buffer.from(bytes.toString('utf8'), 'utf8').equals(bytes);
}

export function toStoredFile(bytes: Buffer): StoredFile {
  return isText(bytes)
    ? { encoding: 'utf8', content: bytes.toString('utf8') }
    : { encoding: 'base64', content: bytes.toString('base64') };
}

export function storedFileBytes(file: StoredFile): Buffer {
  return Buffer.from(file.content, file.encoding === 'utf8' ? 'utf8' : 'base64');
}

/**
 * Reads every regular file under `dir` (recursively) into a map keyed by forward-slash
 * relative paths. Symlinks are refused so a task cannot pull in files from outside its
 * folder. A missing folder reads as an empty map.
 *
 * `lenient` is for snapshots of a run's workspace, which the agent controls: symlinks and
 * files over the limits are left out instead of failing the whole snapshot.
 */
export async function readFileMap(
  dir: string,
  limits: FileMapLimits = DEFINITION_LIMITS,
  options: { lenient?: boolean } = {},
): Promise<FileMap> {
  const root = path.resolve(dir);
  const files: FileMap = {};
  let total = 0;

  async function walk(current: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' && current === root) return;
      throw error;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const absolute = path.join(current, entry.name);
      const relative = path.relative(root, absolute).split(path.sep).join('/');
      const info = await lstat(absolute);
      if (info.isSymbolicLink()) {
        if (options.lenient) continue;
        throw new FileMapLimitError(`Symlinks are not allowed: ${relative}`);
      }
      if (info.isDirectory()) {
        await walk(absolute);
        continue;
      }
      if (!info.isFile()) continue;
      if (info.size > limits.maxFileBytes) {
        if (options.lenient) continue;
        throw new FileMapLimitError(
          `${relative} is ${info.size} bytes; the limit is ${limits.maxFileBytes}`,
        );
      }
      if (total + info.size > limits.maxTotalBytes) {
        if (options.lenient) continue;
        throw new FileMapLimitError(
          `Files under ${dir} exceed ${limits.maxTotalBytes} bytes in total`,
        );
      }
      total += info.size;
      files[relative] = toStoredFile(await readFile(absolute));
    }
  }

  await walk(root);
  return files;
}

/** Writes a file map under `dir`, refusing any path that would land outside it. */
export async function writeFileMap(dir: string, files: FileMap): Promise<void> {
  const root = path.resolve(dir);
  for (const [relative, file] of Object.entries(files)) {
    const target = path.resolve(root, relative);
    if (!target.startsWith(root + path.sep))
      throw new FileMapLimitError(`Path escapes the folder: ${relative}`);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, storedFileBytes(file));
  }
}

/** JSON with object keys sorted, so equal content always hashes equally. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, nested: unknown) => {
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      return Object.fromEntries(
        Object.entries(nested as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)),
      );
    }
    return nested;
  });
}

export function contentHash(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value)).digest('hex');
}
