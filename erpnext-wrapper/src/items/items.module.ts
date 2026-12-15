import { Module } from '@nestjs/common';
import { ErpNextModule } from '../erpnext/erpnext.module.js';
import { ItemsController } from './items.controller.js';
import { ItemsService } from './items.service.js';

/** Items in ERPNext (REQ-ITM-003, 010): Item Attribute, Item (non-stock, ADR-017), GST HSN Code. */
@Module({ imports: [ErpNextModule], controllers: [ItemsController], providers: [ItemsService] })
export class ItemsModule {}
