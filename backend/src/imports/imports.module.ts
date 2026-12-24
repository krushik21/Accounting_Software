import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module.js';
import { ItemsModule } from '../items/items.module.js';
import { OpeningModule } from '../opening/opening.module.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { ImportsController } from './imports.controller.js';
import { ImportsService } from './imports.service.js';

/** Bulk import of customers, suppliers and items from a spreadsheet. */
@Module({
  imports: [CustomersModule, SuppliersModule, ItemsModule, OpeningModule],
  controllers: [ImportsController],
  providers: [ImportsService],
})
export class ImportsModule {}
