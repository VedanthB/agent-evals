import { Controller, Get, Module } from '@nestjs/common';
import { ModelsService } from './models.service.js';
import { RuntimeService } from './runtime.service.js';

@Controller()
class ModelsController {
  constructor(
    private readonly models: ModelsService,
    private readonly runtime: RuntimeService,
  ) {}

  @Get('models')
  list() {
    return this.models.list();
  }

  @Get('runtime')
  describe() {
    return this.runtime.describe();
  }
}

@Module({
  controllers: [ModelsController],
  providers: [ModelsService, RuntimeService],
  exports: [ModelsService, RuntimeService],
})
export class ModelsModule {}
