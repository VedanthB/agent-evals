import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CreateExperimentSchema, type CreateExperiment } from '@agent-evals/contracts';
import { idParam } from '../http/params.js';
import { ExperimentsService } from './experiments.service.js';

@Controller('experiments')
export class ExperimentsController {
  constructor(private readonly experiments: ExperimentsService) {}

  @Get()
  list() {
    return this.experiments.list();
  }

  @Post('estimate')
  @HttpCode(200)
  estimate(@Body({ schema: CreateExperimentSchema }) input: CreateExperiment) {
    return this.experiments.estimate(input);
  }

  @Post()
  create(@Body({ schema: CreateExperimentSchema }) input: CreateExperiment) {
    return this.experiments.create(input);
  }

  @Get(':id')
  get(@Param('id', idParam) id: string) {
    return this.experiments.get(id);
  }

  @Get(':id/definition')
  definition(@Param('id', idParam) id: string) {
    return this.experiments.definition(id);
  }

  @Get(':id/runs')
  runs(@Param('id', idParam) id: string) {
    return this.experiments.runsFor(id);
  }

  /** A task exactly as this experiment ran it; the catalog may have changed since. */
  @Get(':id/tasks/:suiteId/:taskSlug')
  task(
    @Param('id', idParam) id: string,
    @Param('suiteId') suiteId: string,
    @Param('taskSlug') taskSlug: string,
  ) {
    return this.experiments.snapshotTask(id, `${suiteId}/${taskSlug}`);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Param('id', idParam) id: string) {
    return this.experiments.cancel(id);
  }

  @Post(':id/retry-errored')
  @HttpCode(200)
  retryErrored(@Param('id', idParam) id: string) {
    return this.experiments.retryErrored(id);
  }
}
