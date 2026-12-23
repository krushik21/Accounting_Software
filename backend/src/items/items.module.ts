import { Module } from '@nestjs/common';
import { AccountingEngineModule } from '../accounting-engine/accounting-engine.module.js';
import { HsnCatalogService } from './hsn-catalog.service.js';
import { AttributesService } from './attributes.service.js';
import { HsnService } from './hsn.service.js';
import { ItemsSync } from './items-common.js';
import {
  HsnCatalogController,
  ItemAttributesController,
  HsnCodesController,
  ItemsController,
} from './items.controller.js';
import { ItemsService } from './items.service.js';
import { ItemAttributeSyncHandler, ItemSyncHandler } from './items-sync.handler.js';

/** Items (REQ-ITM-001..011): shared HSN/SAC list, options, HSN/SAC codes with GST rates, items and variants, sync to accounting. */
@Module({
  imports: [AccountingEngineModule],
  controllers: [
    HsnCatalogController,
    ItemAttributesController,
    HsnCodesController,
    ItemsController,
  ],
  exports: [HsnService, ItemsService],
  providers: [
    ItemsSync,
    HsnCatalogService,
    AttributesService,
    HsnService,
    ItemsService,
    ItemAttributeSyncHandler,
    ItemSyncHandler,
  ],
})
export class ItemsModule {}
