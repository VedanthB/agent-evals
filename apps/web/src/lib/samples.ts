/**
 * Shortcuts into the sample suites and configs shipped in suites/ and configs/, used by
 * first-run prompts. If a sample is removed, its shortcut opens the form with that field empty.
 */

/** The free comparison: two scripted mock agents, no API key or spend. */
export const tryMockAgentsPath =
  '/experiments/new?baseline=mock-sloppy&candidate=mock-careful&suite=agency-core';

/** The first real comparison worth running: a small model against a large one. */
export const compareModelsPath =
  '/experiments/new?baseline=haiku-baseline&candidate=sonnet-baseline&suite=agency-core';

/** A new config starts as a copy of the plain Haiku config. */
export const newConfigPath = '/configs/new?from=haiku-baseline';

/** The task the Tasks page takes apart: a scored check and an optional, weighted one. */
export const exampleTaskId = 'agency-core/dedupe-contacts';
