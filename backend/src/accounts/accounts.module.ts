import { Module } from '@nestjs/common';
import { AccountingEngineModule } from '../accounting-engine/accounting-engine.module.js';
import { AccountsController } from './accounts.controller.js';
import { AccountsService } from './accounts.service.js';

@Module({
  imports: [AccountingEngineModule],
  controllers: [AccountsController],
  providers: [AccountsService],
  exports: [AccountsService],
})
export class AccountsModule {}
