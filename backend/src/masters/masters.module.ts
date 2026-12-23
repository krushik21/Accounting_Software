import { Module } from '@nestjs/common';
import { AccountingEngineModule } from '../accounting-engine/accounting-engine.module.js';
import { MastersController } from './masters.controller.js';
import { MastersService } from './masters.service.js';
import { BankAccountUsage } from './bank-account-usage.js';
import { ListsSettingsService } from './lists-settings.service.js';
import {
  BankAccountSyncHandler,
  ListEntrySyncHandler,
  PaymentTermsSyncHandler,
  SettingsSyncHandler,
} from './masters-sync.handler.js';
import { ReadinessService } from './readiness.service.js';

/** Default masters (REQ-MST-001..009); built so far: readiness, bank accounts, payment terms, payment modes, lists, sales defaults. */
@Module({
  imports: [AccountingEngineModule],
  controllers: [MastersController],
  exports: [ListsSettingsService],
  providers: [
    MastersService,
    BankAccountUsage,
    ReadinessService,
    ListsSettingsService,
    BankAccountSyncHandler,
    PaymentTermsSyncHandler,
    ListEntrySyncHandler,
    SettingsSyncHandler,
  ],
})
export class MastersModule {}
