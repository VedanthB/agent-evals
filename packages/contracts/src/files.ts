/**
 * File contents carried through the database: task fixtures, checks and solutions, skill
 * folders, and snapshots of a run's final workspace. Text stays readable as UTF-8; anything
 * else is base64.
 */
import { z } from 'zod';

export const StoredFileSchema = z.object({
  encoding: z.enum(['utf8', 'base64']),
  content: z.string(),
});
export type StoredFile = z.infer<typeof StoredFileSchema>;

/** Relative path (forward slashes) to file. */
export const FileMapSchema = z.record(z.string(), StoredFileSchema);
export type FileMap = z.infer<typeof FileMapSchema>;

export const TaskFilesSchema = z.object({
  fixtures: FileMapSchema,
  checks: FileMapSchema,
  solution: FileMapSchema,
});
export type TaskFiles = z.infer<typeof TaskFilesSchema>;
