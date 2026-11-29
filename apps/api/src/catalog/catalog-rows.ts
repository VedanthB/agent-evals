/**
 * Database rows to the read models in @agent-evals/contracts. Internal columns (such as a
 * suite's source path on the server) stay internal, and dates leave as ISO strings.
 */
import type { CatalogTaskRow, ConfigRow, SkillRow, SuiteRow } from '@agent-evals/contracts';
import type { agentConfigs, skills, suites, tasks } from '../database/schema.js';

export function toSuiteRow(suite: typeof suites.$inferSelect, taskCount: number): SuiteRow {
  return {
    id: suite.id,
    name: suite.name,
    description: suite.description,
    source: suite.source,
    definition: suite.definition,
    contentHash: suite.contentHash,
    updatedAt: suite.updatedAt.toISOString(),
    taskCount,
  };
}

export function toTaskRow(task: typeof tasks.$inferSelect): CatalogTaskRow {
  return {
    id: task.id,
    suiteId: task.suiteId,
    slug: task.slug,
    title: task.title,
    tags: task.tags,
    source: task.source,
    definition: task.definition,
    files: task.files,
    contentHash: task.contentHash,
  };
}

export function toSkillRow(skill: typeof skills.$inferSelect): SkillRow {
  return {
    id: skill.id,
    name: skill.name,
    description: skill.description,
    category: skill.category,
    files: skill.files,
    contentHash: skill.contentHash,
  };
}

export function toConfigRow(config: typeof agentConfigs.$inferSelect): ConfigRow {
  return {
    id: config.id,
    name: config.name,
    description: config.description,
    definition: config.definition,
    source: config.source,
    contentHash: config.contentHash,
    createdAt: config.createdAt.toISOString(),
  };
}
