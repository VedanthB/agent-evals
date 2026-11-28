import { Controller, Get, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { RunOutcomeSchema, type RunOutcome } from '@agent-evals/contracts';
import { idParam } from '../http/params.js';
import { RunsService } from './runs.service.js';

const cursor = z.coerce.number().int().min(0).default(0);
const attempt = z.coerce.number().int().positive().optional();
const kind = z.enum(['workspace', 'messages', 'log']);
const outcome = RunOutcomeSchema.optional();
const limit = z.coerce.number().int().min(1).max(50).default(10);

@Controller('runs')
export class RunsController {
  constructor(private readonly runs: RunsService) {}

  /** The most recently finished runs across experiments, e.g. `?outcome=failed&limit=6`. */
  @Get()
  recent(
    @Query('outcome', { schema: outcome }) runOutcome: RunOutcome | undefined,
    @Query('limit', { schema: limit }) count: number,
  ) {
    return this.runs.recent(runOutcome, count);
  }

  @Get(':id')
  get(@Param('id', idParam) id: string) {
    return this.runs.get(id);
  }

  /** Poll with the `cursor` of the last page you read (`after=0` to start) for newer events. */
  @Get(':id/events')
  events(
    @Param('id', idParam) id: string,
    @Query('after', { schema: cursor }) after: number,
    @Query('attempt', { schema: attempt }) selectedAttempt?: number,
  ) {
    return this.runs.events(id, after, selectedAttempt);
  }

  @Get(':id/artifacts/:kind')
  artifact(
    @Param('id', idParam) id: string,
    @Param('kind', { schema: kind }) artifactKind: z.infer<typeof kind>,
    @Query('attempt', { schema: attempt }) selectedAttempt?: number,
  ) {
    return this.runs.artifact(id, artifactKind, selectedAttempt);
  }
}
