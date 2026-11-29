import { z } from 'zod';
import { SlugSchema } from './definitions.js';

export const TASK_TEXT_LIMIT = 12_000;

/** Browser-authored files are single UTF-8 documents in the workspace root. */
const fileName = z
  .string()
  .max(64)
  .regex(/^[a-z0-9][a-z0-9._-]*\.(csv|tsv|txt|md|json)$/i, 'Use a plain text or CSV file name.');
const text = z
  .string()
  .max(TASK_TEXT_LIMIT)
  .refine((value) => !value.includes('\0'), 'Use UTF-8 text.');
const expected = text.refine((value) => Boolean(value.trim()), 'Enter the expected output.');

export const CreateTaskSchema = z
  .object({
    suiteId: SlugSchema.max(64),
    id: SlugSchema.max(64).optional(),
    title: z.string().trim().min(1).max(120),
    prompt: text.refine((value) => Boolean(value.trim()), 'Enter the task prompt.'),
    input: z.object({ name: fileName, content: text }).optional(),
    check: z.discriminatedUnion('type', [
      z.object({ type: z.literal('answer'), expected }),
      z.object({ type: z.literal('file-text'), path: fileName, expected }),
    ]),
  })
  .superRefine((task, ctx) => {
    if (
      task.check.type === 'file-text' &&
      task.input?.name.toLowerCase() === task.check.path.toLowerCase()
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['check', 'path'],
        message: 'Use a different name for the output file.',
      });
    }
    // Keep the UTF-8 JSON request under the server's default 100 KB body limit.
    if (JSON.stringify(task).length > 30_000) {
      ctx.addIssue({ code: 'custom', message: 'Use less than 30,000 characters of task content.' });
    }
  });

export type CreateTask = z.infer<typeof CreateTaskSchema>;
