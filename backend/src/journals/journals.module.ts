import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module.js';
import { SyncModule } from '../sync/sync.module.js';
import { JournalSyncHandler } from './journal-sync.handler.js';
import { JournalsController } from './journals.controller.js';
import { JournalsService } from './journals.service.js';

/** Journal entries (docs/DEVELOPMENT/PLAN_JOURNAL_ENTRY.md). */
@Module({
  imports: [SyncModule, AccountsModule],
  controllers: [JournalsController],
  providers: [JournalsService, JournalSyncHandler],
  exports: [JournalsService],
})
export class JournalsModule {}
