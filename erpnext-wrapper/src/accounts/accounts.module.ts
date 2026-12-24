import { Module } from '@nestjs/common';
import { ErpNextModule } from '../erpnext/erpnext.module.js';
import { AccountsController } from './accounts.controller.js';
import { AccountsService } from './accounts.service.js';

@Module({
  imports: [ErpNextModule],
  controllers: [AccountsController],
  providers: [AccountsService],
})
export class AccountsModule {}
