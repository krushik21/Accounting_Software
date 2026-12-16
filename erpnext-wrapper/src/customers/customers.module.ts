import { Module } from '@nestjs/common';
import { ErpNextModule } from '../erpnext/erpnext.module.js';
import { PartiesModule } from '../parties/parties.module.js';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';

@Module({
  imports: [ErpNextModule, PartiesModule],
  controllers: [CustomersController],
  providers: [CustomersService],
})
export class CustomersModule {}
