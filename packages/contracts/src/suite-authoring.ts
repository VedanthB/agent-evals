import { z } from 'zod';
import {
  HERMES_MEMORY_CHARACTER_LIMIT,
  HERMES_MEMORY_ENTRY_DELIMITER,
  SlugSchema,
} from './definitions.js';

const plainText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !value.includes('\0'), 'Use plain text.');

export const CreateSuiteSchema = z.object({
  id: SlugSchema.max(64).refine((id) => id !== 'new-task', 'This ID is reserved.'),
  name: plainText(120),
  description: plainText(2000),
  memory: z
    .array(
      plainText(HERMES_MEMORY_CHARACTER_LIMIT).refine(
        (entry) => !entry.includes(HERMES_MEMORY_ENTRY_DELIMITER),
        'Enter each memory note separately.',
      ),
    )
    .refine(
      (entries) =>
        entries.join(HERMES_MEMORY_ENTRY_DELIMITER).length <= HERMES_MEMORY_CHARACTER_LIMIT,
      `Keep the shared memory within ${HERMES_MEMORY_CHARACTER_LIMIT} characters combined.`,
    )
    .optional(),
});

export type CreateSuite = z.infer<typeof CreateSuiteSchema>;
