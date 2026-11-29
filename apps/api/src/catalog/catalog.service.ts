import { Inject, Injectable, Logger, NotFoundException, ConflictException } from '@nestjs/common';
import { and, asc, eq, inArray, notExists, notInArray, sql } from 'drizzle-orm';
import { SuiteDefinitionSchema } from '@agent-evals/contracts';
import type {
  AgentConfigDefinition,
  CatalogTaskRow,
  Check,
  ConfigRow,
  CreateSuite,
  CreateTask,
  SkillRow,
  SuiteRow,
  SuiteWithTasks,
  TaskDefinition,
  TaskFiles,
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

  /** Synchronizes file-backed definitions while retaining browser-authored definitions. */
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
          source: 'file' as const,
          sourcePath: suite.sourcePath,
          updatedAt: new Date(),
        };
        const [importedSuite] = await tx
          .insert(suites)
          .values(row)
          .onConflictDoUpdate({
            target: suites.id,
            set: row,
            setWhere: eq(suites.source, 'file'),
          })
          .returning({ id: suites.id });
        if (!importedSuite) {
          this.logger.warn(`Local suite ${suite.definition.id} already uses that file's ID`);
          continue;
        }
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
          const [imported] = await tx
            .insert(tasks)
            .values(taskRow)
            .onConflictDoUpdate({
              target: tasks.id,
              set: taskRow,
              setWhere: eq(tasks.source, 'file'),
            })
            .returning({ id: tasks.id });
          if (!imported) this.logger.warn(`Local task ${task.id} already uses that file's ID`);
        }
        const keep = suite.tasks.map((task) => task.id);
        await tx
          .delete(tasks)
          .where(
            and(
              eq(tasks.suiteId, suite.definition.id),
              eq(tasks.source, 'file'),
              keep.length ? notInArray(tasks.id, keep) : undefined,
            ),
          );
      }
      const suiteIds = catalog.suites.map((suite) => suite.definition.id);
      if (suiteIds.length) {
        await tx
          .delete(tasks)
          .where(and(notInArray(tasks.suiteId, suiteIds), eq(tasks.source, 'file')));
        await tx
          .delete(suites)
          .where(
            and(
              notInArray(suites.id, suiteIds),
              eq(suites.source, 'file'),
              notExists(
                tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.suiteId, suites.id)),
              ),
            ),
          );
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
        const [imported] = await tx
          .insert(agentConfigs)
          .values(row)
          .onConflictDoUpdate({
            target: agentConfigs.id,
            set: row,
            setWhere: eq(agentConfigs.source, 'file'),
          })
          .returning({ id: agentConfigs.id });
        if (!imported)
          this.logger.warn(`Local config ${config.definition.id} already uses that file's ID`);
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

  async createSuite({ memory, ...draft }: CreateSuite): Promise<SuiteRow> {
    const definition = SuiteDefinitionSchema.parse({ ...draft, scenario: { memory } });
    const [created] = await this.db
      .insert(suites)
      .values({
        ...draft,
        definition,
        contentHash: contentHash({ definition, tasks: [] }),
        source: 'ui',
      })
      .onConflictDoNothing()
      .returning();
    if (!created) throw new ConflictException(`A suite with ID "${draft.id}" already exists`);
    return toSuiteRow(created, 0);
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
        source: tasks.source,
        contentHash: tasks.contentHash,
      })
      .from(tasks)
      .innerJoin(suites, eq(tasks.suiteId, suites.id))
      .orderBy(asc(tasks.suiteId), asc(tasks.slug));
  }

  async getTask(id: string): Promise<CatalogTaskRow> {
    const task = await this.db.query.tasks.findFirst({ where: eq(tasks.id, id) });
    if (!task) throw new NotFoundException(`Task "${id}" not found`);
    return toTaskRow(task);
  }

  /** Translate the small editor form to the same task shape the runner already uses. */
  async createTask(draft: CreateTask): Promise<CatalogTaskRow> {
    const { check, input } = draft;
    const rule: Check =
      check.type === 'answer'
        ? {
            id: 'exact-reply',
            type: 'answer',
            match: 'equals',
            expected: check.expected,
            caseInsensitive: false,
            tolerance: 0,
            required: true,
            weight: 1,
          }
        : { ...check, id: 'expected-file', required: true, weight: 1 };
    const definition: TaskDefinition = {
      id: draft.id,
      title: draft.title,
      tags: [],
      prompt: draft.prompt,
      limits: {},
      checks: [rule],
      ...(check.type === 'answer' ? { referenceAnswer: check.expected } : {}),
    };
    const files: TaskFiles = {
      fixtures: input ? { [input.name]: { encoding: 'utf8', content: input.content } } : {},
      checks: {},
      solution:
        check.type === 'file-text'
          ? { [check.path]: { encoding: 'utf8', content: check.expected } }
          : {},
    };
    return this.db.transaction(async (tx) => {
      const [suite] = await tx
        .select({ id: suites.id })
        .from(suites)
        .where(eq(suites.id, draft.suiteId))
        .for('key share');
      if (!suite) throw new NotFoundException(`Suite "${draft.suiteId}" not found`);
      const id = `${suite.id}/${definition.id}`;
      const [created] = await tx
        .insert(tasks)
        .values({
          id,
          suiteId: suite.id,
          slug: definition.id,
          title: definition.title,
          tags: definition.tags,
          definition,
          files,
          contentHash: contentHash({ task: definition, files }),
          source: 'ui',
        })
        .onConflictDoNothing()
        .returning();
      if (!created)
        throw new ConflictException(`A task with ID "${draft.id}" already exists in this suite`);
      return toTaskRow(created);
    });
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
      .onConflictDoNothing({ target: agentConfigs.id })
      .returning();
    if (!row) throw new ConflictException(`A config with id "${definition.id}" already exists`);
    return toConfigRow(row);
  }
}
