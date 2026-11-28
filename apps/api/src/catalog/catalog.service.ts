import { Inject, Injectable, Logger, NotFoundException, ConflictException } from '@nestjs/common';
import { and, asc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import type {
  AgentConfigDefinition,
  ConfigRow,
  SkillRow,
  SuiteRow,
  SuiteWithTasks,
  TaskRow,
  TaskSummary,
} from '@agent-evals/contracts';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { DATABASE, type Database } from '../database/database.module.js';
import { agentConfigs, skills, suites, tasks } from '../database/schema.js';
import { loadCatalog, type Catalog } from './catalog-loader.js';
import { toConfigRow, toSkillRow, toSuiteRow, toTaskRow } from './catalog-rows.js';
import { contentHash } from './file-map.js';

/**
 * Keeps the database's copy of the catalog in step with the files, and answers catalog
 * queries. Experiments never read these tables while running: they run from the snapshot
 * taken at launch.
 */
@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Imports the catalog from disk; rows whose files were removed are deleted. */
  async syncFromDisk(): Promise<Catalog> {
    const catalog = await loadCatalog(this.config.CATALOG_DIR);
    await this.db.transaction(async (tx) => {
      for (const suite of catalog.suites) {
        const row = {
          id: suite.definition.id,
          name: suite.definition.name,
          description: suite.definition.description,
          definition: suite.definition,
          contentHash: suite.contentHash,
          sourcePath: suite.sourcePath,
          updatedAt: new Date(),
        };
        await tx.insert(suites).values(row).onConflictDoUpdate({ target: suites.id, set: row });
        for (const task of suite.tasks) {
          const taskRow = {
            id: task.id,
            suiteId: suite.definition.id,
            slug: task.definition.id,
            title: task.definition.title,
            tags: task.definition.tags,
            definition: task.definition,
            files: task.files,
            contentHash: task.contentHash,
            updatedAt: new Date(),
          };
          await tx
            .insert(tasks)
            .values(taskRow)
            .onConflictDoUpdate({ target: tasks.id, set: taskRow });
        }
        const keep = suite.tasks.map((task) => task.id);
        await tx
          .delete(tasks)
          .where(
            and(
              eq(tasks.suiteId, suite.definition.id),
              keep.length ? notInArray(tasks.id, keep) : undefined,
            ),
          );
      }
      const suiteIds = catalog.suites.map((suite) => suite.definition.id);
      if (suiteIds.length) {
        await tx.delete(tasks).where(notInArray(tasks.suiteId, suiteIds));
        await tx.delete(suites).where(notInArray(suites.id, suiteIds));
      }

      for (const skill of catalog.skills) {
        const row = { ...skill, updatedAt: new Date() };
        await tx.insert(skills).values(row).onConflictDoUpdate({ target: skills.id, set: row });
      }
      const skillIds = catalog.skills.map((skill) => skill.id);
      if (skillIds.length) await tx.delete(skills).where(notInArray(skills.id, skillIds));

      for (const config of catalog.configs) {
        const row = {
          id: config.definition.id,
          name: config.definition.name,
          description: config.definition.description,
          definition: config.definition,
          source: 'file' as const,
          contentHash: config.contentHash,
          updatedAt: new Date(),
        };
        await tx
          .insert(agentConfigs)
          .values(row)
          .onConflictDoUpdate({ target: agentConfigs.id, set: row });
      }
      const fileConfigIds = catalog.configs.map((config) => config.definition.id);
      await tx
        .delete(agentConfigs)
        .where(
          and(
            eq(agentConfigs.source, 'file'),
            fileConfigIds.length ? notInArray(agentConfigs.id, fileConfigIds) : undefined,
          ),
        );
    });
    this.logger.log(
      `Catalog synced: ${catalog.suites.length} suites, ${catalog.suites.reduce((n, s) => n + s.tasks.length, 0)} tasks, ` +
        `${catalog.configs.length} configs, ${catalog.skills.length} skills`,
    );
    return catalog;
  }

  async listSuites(): Promise<SuiteRow[]> {
    const [rows, counts] = await Promise.all([
      this.db.query.suites.findMany({ orderBy: (suite, { asc }) => [asc(suite.id)] }),
      this.db
        .select({ suiteId: tasks.suiteId, count: sql<number>`count(*)::int` })
        .from(tasks)
        .groupBy(tasks.suiteId),
    ]);
    const taskCounts = new Map(counts.map((row) => [row.suiteId, row.count]));
    return rows.map((suite) => toSuiteRow(suite, taskCounts.get(suite.id) ?? 0));
  }

  async getSuite(id: string): Promise<SuiteWithTasks> {
    const suite = await this.db.query.suites.findFirst({ where: eq(suites.id, id) });
    if (!suite) throw new NotFoundException(`Suite "${id}" not found`);
    const suiteTasks = await this.db.query.tasks.findMany({
      where: eq(tasks.suiteId, id),
      orderBy: (task, { asc }) => [asc(task.slug)],
    });
    return { ...toSuiteRow(suite, suiteTasks.length), tasks: suiteTasks.map(toTaskRow) };
  }

  /** Every task's name and labels, without definitions or files: what search and lists need. */
  listTasks(): Promise<TaskSummary[]> {
    return this.db
      .select({
        id: tasks.id,
        suiteId: tasks.suiteId,
        suiteName: suites.name,
        slug: tasks.slug,
        title: tasks.title,
        tags: tasks.tags,
        contentHash: tasks.contentHash,
      })
      .from(tasks)
      .innerJoin(suites, eq(tasks.suiteId, suites.id))
      .orderBy(asc(tasks.suiteId), asc(tasks.slug));
  }

  async getTask(id: string): Promise<TaskRow> {
    const task = await this.db.query.tasks.findFirst({ where: eq(tasks.id, id) });
    if (!task) throw new NotFoundException(`Task "${id}" not found`);
    return toTaskRow(task);
  }

  async listSkills(): Promise<SkillRow[]> {
    const rows = await this.db.query.skills.findMany({
      orderBy: (skill, { asc }) => [asc(skill.id)],
    });
    return rows.map(toSkillRow);
  }

  async listConfigs(): Promise<ConfigRow[]> {
    const rows = await this.db.query.agentConfigs.findMany({
      orderBy: (config, { asc }) => [asc(config.id)],
    });
    return rows.map(toConfigRow);
  }

  async getConfig(id: string): Promise<ConfigRow> {
    const config = await this.db.query.agentConfigs.findFirst({ where: eq(agentConfigs.id, id) });
    if (!config) throw new NotFoundException(`Config "${id}" not found`);
    return toConfigRow(config);
  }

  /** Saves a config created in the UI. Ids are never reused, so experiments stay unambiguous. */
  async createConfig(definition: AgentConfigDefinition): Promise<ConfigRow> {
    const existing = await this.db.query.agentConfigs.findFirst({
      where: eq(agentConfigs.id, definition.id),
    });
    if (existing) throw new ConflictException(`A config with id "${definition.id}" already exists`);
    if (definition.skills.length) {
      const found = await this.db
        .select({ id: skills.id })
        .from(skills)
        .where(inArray(skills.id, definition.skills));
      const missing = definition.skills.filter((skill) => !found.some((row) => row.id === skill));
      if (missing.length) throw new NotFoundException(`Unknown skill(s): ${missing.join(', ')}`);
    }
    const [row] = await this.db
      .insert(agentConfigs)
      .values({
        id: definition.id,
        name: definition.name,
        description: definition.description,
        definition,
        source: 'ui',
        contentHash: contentHash(definition),
      })
      .returning();
    return toConfigRow(row!);
  }
}
