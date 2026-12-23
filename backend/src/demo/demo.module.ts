import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module.js';
import { ItemsModule } from '../items/items.module.js';
import { MastersModule } from '../masters/masters.module.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { DemoController } from './demo.controller.js';
import { DemoService } from './demo.service.js';

@Module({
  imports: [MastersModule, ItemsModule, CustomersModule, SuppliersModule],
  controllers: [DemoController],
  providers: [DemoService],
})
export class DemoModule {}
