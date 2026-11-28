import { Module } from '@nestjs/common';
import { AppConfigModule } from '../config/config.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { ModelsModule } from '../models/models.module.js';
import { AGENT_RUNNER, hermesAgentRunner } from './agent-runner.js';
import { SchedulerService } from './scheduler.service.js';

/** The worker process: no HTTP, just the scheduler and what it needs. */
@Module({
  imports: [AppConfigModule, DatabaseModule, ModelsModule],
  providers: [{ provide: AGENT_RUNNER, useValue: hermesAgentRunner }, SchedulerService],
})
export class WorkerModule {}
