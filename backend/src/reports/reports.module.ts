import { Module } from '@nestjs/common';
import { AccountingEngineModule } from '../accounting-engine/accounting-engine.module.js';
import { AccountingReportsController, GstReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';

@Module({
  imports: [AccountingEngineModule],
  controllers: [AccountingReportsController, GstReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
