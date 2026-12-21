import { Module } from '@nestjs/common';
import { AccountingEngineModule } from '../accounting-engine/accounting-engine.module.js';
import { SyncModule } from '../sync/sync.module.js';
import { PurchaseAccountingService } from './purchase-accounting.service.js';
import { PurchaseDocsService } from './purchase-docs.service.js';
import {
  DebitNoteSyncHandler,
  PurchaseInvoiceSyncHandler,
  SupplierPaymentSyncHandler,
} from './purchase-sync.handler.js';
import {
  DebitNotesController,
  PurchaseInvoicesController,
  PurchaseOrdersController,
  PurchaseReceiptsController,
  PurchaseReturnsController,
  StockController,
  SupplierPaymentsController,
} from './purchase.controller.js';

@Module({
  imports: [SyncModule, AccountingEngineModule],
  controllers: [
    PurchaseOrdersController,
    PurchaseReceiptsController,
    PurchaseReturnsController,
    StockController,
    PurchaseInvoicesController,
    DebitNotesController,
    SupplierPaymentsController,
  ],
  providers: [
    PurchaseDocsService,
    PurchaseAccountingService,
    PurchaseInvoiceSyncHandler,
    DebitNoteSyncHandler,
    SupplierPaymentSyncHandler,
  ],
  exports: [PurchaseDocsService, PurchaseAccountingService],
})
export class PurchaseModule {}
