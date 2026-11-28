import { Controller, Get, Module, NotFoundException, Param } from '@nestjs/common';
import { ExperimentsModule } from '../experiments/experiments.module.js';
import { idParam } from '../http/params.js';
import { ReportsService } from './reports.service.js';
import { ResultsImportService } from './results-import.service.js';

@Controller('experiments')
class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly results: ResultsImportService,
  ) {}

  @Get(':id/report')
  report(@Param('id', idParam) id: string) {
    return this.reports.report(id);
  }

  @Get(':id/export')
  async export(@Param('id', idParam) id: string) {
    const bundle = await this.results.export(id);
    if (!bundle) throw new NotFoundException(`Experiment "${id}" not found`);
    return bundle;
  }
}

@Module({
  imports: [ExperimentsModule],
  controllers: [ReportsController],
  providers: [ReportsService, ResultsImportService],
  exports: [ResultsImportService],
})
export class ReportsModule {}
