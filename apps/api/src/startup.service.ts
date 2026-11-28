import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { CatalogService } from './catalog/catalog.service.js';
import { APP_CONFIG, type AppConfig } from './config/app-config.js';
import type pg from 'pg';
import { PG_POOL } from './database/database.module.js';
import { runMigrations } from './database/migrate.js';
import { ResultsImportService } from './reports/results-import.service.js';

/** Brings the database up to date and the catalog in step with the files, before serving. */
@Injectable()
export class StartupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(StartupService.name);

  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly catalog: CatalogService,
    private readonly results: ResultsImportService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await runMigrations(this.pool);
    await this.catalog.syncFromDisk();
    if (this.config.IMPORT_BUNDLED_RESULTS) {
      const imported = await this.results.importBundledIfEmpty();
      if (imported > 0) this.logger.log(`Loaded ${imported} bundled experiment(s) from results/`);
    }
  }
}
