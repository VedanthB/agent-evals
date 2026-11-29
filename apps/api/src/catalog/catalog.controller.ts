import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import {
  AgentConfigDefinitionSchema,
  CreateSuiteSchema,
  CreateTaskSchema,
  type AgentConfigDefinition,
  type CreateSuite,
  type CreateTask,
} from '@agent-evals/contracts';
import { CatalogService } from './catalog.service.js';

/** Browse suites and skills, and manage the local task and agent catalogs. */
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('suites')
  listSuites() {
    return this.catalog.listSuites();
  }

  @Post('suites')
  createSuite(@Body({ schema: CreateSuiteSchema }) draft: CreateSuite) {
    return this.catalog.createSuite(draft);
  }

  @Get('suites/:id')
  getSuite(@Param('id') id: string) {
    return this.catalog.getSuite(id);
  }

  @Get('tasks')
  listTasks() {
    return this.catalog.listTasks();
  }

  @Post('tasks')
  createTask(@Body({ schema: CreateTaskSchema }) draft: CreateTask) {
    return this.catalog.createTask(draft);
  }

  /** Task ids contain a slash (`<suite>/<task>`), so the id is split across two segments. */
  @Get('tasks/:suiteId/:taskId')
  getTask(@Param('suiteId') suiteId: string, @Param('taskId') taskId: string) {
    return this.catalog.getTask(`${suiteId}/${taskId}`);
  }

  @Get('skills')
  listSkills() {
    return this.catalog.listSkills();
  }

  @Get('configs')
  listConfigs() {
    return this.catalog.listConfigs();
  }

  @Get('configs/:id')
  getConfig(@Param('id') id: string) {
    return this.catalog.getConfig(id);
  }

  @Post('configs')
  createConfig(@Body({ schema: AgentConfigDefinitionSchema }) definition: AgentConfigDefinition) {
    return this.catalog.createConfig(definition);
  }
}
