import { Module } from '@nestjs/common';
import { AttributesService } from './attributes.service.js';
import { HsnService } from './hsn.service.js';
import { ItemsSync } from './items-common.js';
import {
  ItemAttributesController,
  HsnCodesController,
  ItemsController,
} from './items.controller.js';
import { ItemsService } from './items.service.js';
import { ItemAttributeSyncHandler, ItemSyncHandler } from './items-sync.handler.js';

/** Items (REQ-ITM-001..010): options, HSN/SAC codes with GST rates, items and variants, sync to accounting. */
@Module({
  controllers: [ItemAttributesController, HsnCodesController, ItemsController],
  providers: [
    ItemsSync,
    AttributesService,
    HsnService,
    ItemsService,
    ItemAttributeSyncHandler,
    ItemSyncHandler,
  ],
})
export class ItemsModule {}
