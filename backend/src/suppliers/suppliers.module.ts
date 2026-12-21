import { Module } from '@nestjs/common';
import { AccountingEngineModule } from '../accounting-engine/accounting-engine.module.js';
import { SyncModule } from '../sync/sync.module.js';
import { SuppliersController, TdsSectionsController } from './suppliers.controller.js';
import { SuppliersService } from './suppliers.service.js';
import {
  SupplierBankSyncHandler,
  SupplierSyncHandler,
  TdsCategorySyncHandler,
} from './suppliers-sync.handler.js';
import { TdsSectionsService } from './tds-sections.service.js';

@Module({
  imports: [SyncModule, AccountingEngineModule],
  controllers: [TdsSectionsController, SuppliersController],
  providers: [
    TdsSectionsService,
    SuppliersService,
    TdsCategorySyncHandler,
    SupplierSyncHandler,
    SupplierBankSyncHandler,
  ],
  exports: [TdsSectionsService, SuppliersService],
})
export class SuppliersModule {}
