import { Module } from '@nestjs/common';
import { AccountingEngineModule } from '../accounting-engine/accounting-engine.module.js';
import { SyncModule } from '../sync/sync.module.js';
import { SalesAccountingService } from './sales-accounting.service.js';
import { SalesDocsService } from './sales-docs.service.js';
import {
  CreditNoteSyncHandler,
  CustomerPaymentSyncHandler,
  SalesInvoiceSyncHandler,
} from './sales-sync.handler.js';
import {
  CreditNotesController,
  CustomerPaymentsController,
  DeliveryNotesController,
  SalesInvoicesController,
  SalesOrdersController,
  SalesReturnsController,
} from './sales.controller.js';

@Module({
  imports: [SyncModule, AccountingEngineModule],
  controllers: [
    SalesOrdersController,
    DeliveryNotesController,
    SalesReturnsController,
    SalesInvoicesController,
    CreditNotesController,
    CustomerPaymentsController,
  ],
  providers: [
    SalesDocsService,
    SalesAccountingService,
    SalesInvoiceSyncHandler,
    CreditNoteSyncHandler,
    CustomerPaymentSyncHandler,
  ],
  exports: [SalesDocsService, SalesAccountingService],
})
export class SalesModule {}
