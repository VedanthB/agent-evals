import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import * as schema from './schema.js';

export type Database = NodePgDatabase<typeof schema>;

export const DATABASE = Symbol('DATABASE');
/** The pg pool itself, for the few callers that need one connection (the migration lock). */
export const PG_POOL = Symbol('PG_POOL');

/**
 * One pg pool per process, wrapped in Drizzle. The pool closes on application shutdown,
 * after Nest has stopped the HTTP server or the worker loop.
 */
@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        new pg.Pool({
          connectionString: config.DATABASE_URL,
          max: 10,
          application_name: 'agent-evals',
        }),
    },
    {
      provide: DATABASE,
      inject: [PG_POOL],
      useFactory: (pool: pg.Pool): Database => drizzle(pool, { schema }),
    },
  ],
  exports: [DATABASE, PG_POOL],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
