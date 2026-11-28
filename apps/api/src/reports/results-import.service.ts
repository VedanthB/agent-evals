/**
 * Exports an experiment with its runs, traces, checks and artifacts as one JSON bundle,
 * and loads bundles from `results/` when the database has no experiments yet. That is how
 * the real experiments ship with the repository and open without a key or any spend.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { eq, inArray, sql } from 'drizzle-orm';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { DATABASE, type Database } from '../database/database.module.js';
import { checkResults, experiments, runArtifacts, runEvents, runs } from '../database/schema.js';

export const BUNDLE_FORMAT = 'agent-evals.experiment.v1';

/** Dates travel as ISO strings in JSON; bring them back for timestamp columns. */
function revive<T extends Record<string, unknown>>(row: T, dateKeys: string[]): T {
  const copy: Record<string, unknown> = { ...row };
  for (const key of dateKeys) {
    if (typeof copy[key] === 'string') copy[key] = new Date(copy[key] as string);
  }
  return copy as T;
}

const EXPERIMENT_DATES = ['createdAt', 'startedAt', 'finishedAt', 'cancelRequestedAt'];
const RUN_DATES = ['createdAt', 'startedAt', 'finishedAt', 'leaseExpiresAt', 'notBefore'];

@Injectable()
export class ResultsImportService {
  private readonly logger = new Logger(ResultsImportService.name);

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async export(experimentId: string) {
    const experiment = await this.db.query.experiments.findFirst({
      where: eq(experiments.id, experimentId),
    });
    if (!experiment) return null;
    const runRows = await this.db.select().from(runs).where(eq(runs.experimentId, experimentId));
    const runIds = runRows.map((row) => row.id);
    const inRuns = <T extends { runId: unknown }>(table: T) =>
      runIds.length ? inArray(table.runId as never, runIds) : sql`false`;
    return {
      format: BUNDLE_FORMAT,
      exportedAt: new Date().toISOString(),
      experiment,
      runs: runRows,
      events: runIds.length ? await this.db.select().from(runEvents).where(inRuns(runEvents)) : [],
      checks: runIds.length
        ? await this.db.select().from(checkResults).where(inRuns(checkResults))
        : [],
      artifacts: runIds.length
        ? await this.db.select().from(runArtifacts).where(inRuns(runArtifacts))
        : [],
    };
  }

  /** Loads `results/*.json` once, into an empty database. Returns how many were loaded. */
  async importBundledIfEmpty(): Promise<number> {
    const [existing] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(experiments);
    if ((existing?.count ?? 0) > 0) return 0;
    const dir = path.join(this.config.CATALOG_DIR, 'results');
    let files: string[];
    try {
      files = (await readdir(dir)).filter((name) => name.endsWith('.json')).sort();
    } catch {
      return 0;
    }
    let imported = 0;
    for (const file of files) {
      try {
        const bundle = JSON.parse(await readFile(path.join(dir, file), 'utf8')) as {
          format: string;
          experiment: Record<string, unknown>;
          runs: Record<string, unknown>[];
          events: Record<string, unknown>[];
          checks: Record<string, unknown>[];
          artifacts: Record<string, unknown>[];
        };
        if (bundle.format !== BUNDLE_FORMAT) {
          this.logger.warn(`Skipping ${file}: unknown format ${bundle.format}`);
          continue;
        }
        await this.db.transaction(async (tx) => {
          await tx
            .insert(experiments)
            .values(revive(bundle.experiment, EXPERIMENT_DATES) as typeof experiments.$inferInsert);
          if (bundle.runs.length) {
            await tx
              .insert(runs)
              .values(
                bundle.runs.map((row) => revive(row, RUN_DATES)) as (typeof runs.$inferInsert)[],
              );
          }
          for (const [table, rows, dates] of [
            [runEvents, bundle.events, ['ts']],
            [checkResults, bundle.checks, ['createdAt']],
            [runArtifacts, bundle.artifacts, ['createdAt']],
          ] as const) {
            // Insert in chunks; Postgres caps the number of bind parameters per statement.
            for (let start = 0; start < rows.length; start += 500) {
              const chunk = rows.slice(start, start + 500).map((row) => {
                const { id: _id, ...rest } = revive(row, [...dates]);
                return rest;
              });
              if (chunk.length) await tx.insert(table).values(chunk as never);
            }
          }
        });
        imported += 1;
      } catch (error) {
        this.logger.error(`Could not load ${file}: ${String(error)}`);
      }
    }
    return imported;
  }
}
