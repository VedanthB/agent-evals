import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { AgentConfigDefinitionSchema, type AgentConfigDefinition } from '@agent-evals/contracts';
import { CatalogService } from './catalog.service.js';

/** Read access to suites, tasks and skills, and create access for agent configs. */
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('suites')
  listSuites() {
    return this.catalog.listSuites();
  }

  @Get('suites/:id')
  getSuite(@Param('id') id: string) {
    return this.catalog.getSuite(id);
  }

  @Get('tasks')
  listTasks() {
    return this.catalog.listTasks();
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
