import { Module } from '@nestjs/common';
import { ErpNextModule } from '../erpnext/erpnext.module.js';
import { SalesController } from './sales.controller.js';
import { SalesService } from './sales.service.js';

@Module({
  imports: [ErpNextModule],
  controllers: [SalesController],
  providers: [SalesService],
})
export class SalesModule {}
