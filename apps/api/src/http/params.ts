import { z } from 'zod';

/**
 * Options for `@Param('id', idParam)` on routes keyed by an experiment or run id, so a
 * malformed id is a 400 at the edge instead of a database error.
 */
export const idParam = { schema: z.uuid() } as const;
