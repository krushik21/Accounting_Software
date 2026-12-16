import { Module } from '@nestjs/common';
import { ErpNextModule } from '../erpnext/erpnext.module.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';

@Module({
  imports: [ErpNextModule],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
