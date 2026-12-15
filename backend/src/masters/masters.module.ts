import { Module } from '@nestjs/common';
import { AccountingEngineModule } from '../accounting-engine/accounting-engine.module.js';
import { MastersController } from './masters.controller.js';
import { MastersService } from './masters.service.js';
import { BankAccountSyncHandler, PaymentTermsSyncHandler } from './masters-sync.handler.js';
import { ReadinessService } from './readiness.service.js';

/** Default masters (REQ-MST-001..009); this release: readiness, bank accounts, payment terms. */
@Module({
  imports: [AccountingEngineModule],
  controllers: [MastersController],
  providers: [MastersService, ReadinessService, BankAccountSyncHandler, PaymentTermsSyncHandler],
})
export class MastersModule {}
