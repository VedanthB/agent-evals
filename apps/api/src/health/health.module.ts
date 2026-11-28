import { Controller, Get, Inject, Module, ServiceUnavailableException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { DATABASE, type Database } from '../database/database.module.js';
import { ModelsModule } from '../models/models.module.js';
import { RuntimeService } from '../models/runtime.service.js';

/** A worker counts as alive if it renewed a lease or claimed work in the last two minutes. */
const WORKER_RECENT_SECONDS = 120;
/** A free worker claims a ready run within seconds; one waiting longer means none is taking work. */
const STALLED_AFTER_SECONDS = 30;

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
    const workers = await this.db.execute<{ busy: number; waiting: number }>(sql`
      SELECT
        count(*) FILTER (
          WHERE status = 'running'
            AND lease_expires_at > now() - make_interval(secs => ${WORKER_RECENT_SECONDS})
        )::int AS busy,
        count(*) FILTER (
          WHERE status = 'queued'
            AND coalesce(not_before, created_at) < now() - make_interval(secs => ${STALLED_AFTER_SECONDS})
        )::int AS waiting
      FROM runs
    `);
    const runtime = await this.runtime.describe();
    return {
      status: 'ok',
      database: 'up',
      runsInProgress: workers.rows[0]?.busy ?? 0,
      // Only meaningful with nothing running: a busy worker leaves the rest waiting by design.
      runsWaiting: workers.rows[0]?.busy ? 0 : (workers.rows[0]?.waiting ?? 0),
      hermes: runtime.hermes,
      hermesAvailable: runtime.available,
      providers: {
        anthropic: Boolean(this.config.ANTHROPIC_API_KEY),
        openrouter: Boolean(this.config.OPENROUTER_API_KEY),
      },
    };
  }
}

@Module({ imports: [ModelsModule], controllers: [HealthController] })
export class HealthModule {}
