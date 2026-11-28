import { Controller, Get, Inject, Module, ServiceUnavailableException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { DATABASE, type Database } from '../database/database.module.js';
import { ModelsModule } from '../models/models.module.js';
import { RuntimeService } from '../models/runtime.service.js';

/** A worker counts as alive if it renewed a lease or claimed work in the last two minutes. */
const WORKER_RECENT_SECONDS = 120;

@Controller('health')
class HealthController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly runtime: RuntimeService,
  ) {}

  /** Readiness: the database answers. Also reports the worker and Hermes, for the UI. */
  @Get()
  async check() {
    try {
      await this.db.execute(sql`select 1`);
    } catch (error) {
      throw new ServiceUnavailableException({ database: 'down', error: String(error) });
    }
    const workers = await this.db.execute<{ busy: number }>(sql`
      SELECT count(*)::int AS busy FROM runs
      WHERE status = 'running' AND lease_expires_at > now() - make_interval(secs => ${WORKER_RECENT_SECONDS})
    `);
    const runtime = await this.runtime.describe();
    return {
      status: 'ok',
      database: 'up',
      runsInProgress: workers.rows[0]?.busy ?? 0,
      hermes: runtime.hermes,
      hermesAvailable: runtime.available,
      openRouterConfigured: Boolean(this.config.OPENROUTER_API_KEY),
    };
  }
}

@Module({ imports: [ModelsModule], controllers: [HealthController] })
export class HealthModule {}
