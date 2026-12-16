import { Module } from '@nestjs/common';
import { ErpNextModule } from '../erpnext/erpnext.module.js';
import { PartiesModule } from '../parties/parties.module.js';
import { SuppliersController } from './suppliers.controller.js';
import { SuppliersService } from './suppliers.service.js';

@Module({
  imports: [ErpNextModule, PartiesModule],
  controllers: [SuppliersController],
  providers: [SuppliersService],
})
export class SuppliersModule {}
