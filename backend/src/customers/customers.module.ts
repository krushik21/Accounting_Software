import { Module } from '@nestjs/common';
import { SyncModule } from '../sync/sync.module.js';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';
import { CustomerBankSyncHandler, CustomerSyncHandler } from './customers-sync.handler.js';

@Module({
  imports: [SyncModule],
  controllers: [CustomersController],
  providers: [CustomersService, CustomerSyncHandler, CustomerBankSyncHandler],
  exports: [CustomersService],
})
export class CustomersModule {}
