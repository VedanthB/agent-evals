import { Controller, Get, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { RunsService } from './runs.service.js';

const cursor = z.coerce.number().int().min(0).default(0);
const attempt = z.coerce.number().int().positive().optional();
const kind = z.enum(['workspace', 'messages', 'log']);

@Controller('runs')
export class RunsController {
  constructor(private readonly runs: RunsService) {}

  @Get(':id')
  get(@Param('id') id: string) {
    return this.runs.get(id);
  }

  /** Poll with the last `seq` you have to receive only newer events. */
  @Get(':id/events')
  events(
    @Param('id') id: string,
    @Query('afterSeq', { schema: cursor }) afterSeq: number,
    @Query('attempt', { schema: attempt }) selectedAttempt?: number,
  ) {
    return this.runs.events(id, afterSeq, selectedAttempt);
  }

  @Get(':id/artifacts/:kind')
  artifact(
    @Param('id') id: string,
    @Param('kind', { schema: kind }) artifactKind: z.infer<typeof kind>,
    @Query('attempt', { schema: attempt }) selectedAttempt?: number,
  ) {
    return this.runs.artifact(id, artifactKind, selectedAttempt);
  }
}
