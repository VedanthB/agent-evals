import { Module } from '@nestjs/common';
import { CatalogModule } from './catalog/catalog.module.js';
import { AppConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { ExperimentsModule } from './experiments/experiments.module.js';
import { HealthModule } from './health/health.module.js';
import { ModelsModule } from './models/models.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { RunsModule } from './runs/runs.module.js';
import { StartupService } from './startup.service.js';

/** The HTTP API. The worker is a separate process (src/worker.ts). */
@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    CatalogModule,
    ModelsModule,
    ExperimentsModule,
    RunsModule,
    ReportsModule,
    HealthModule,
  ],
  providers: [StartupService],
})
export class AppModule {}
