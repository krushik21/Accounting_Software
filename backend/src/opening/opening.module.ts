import { Module } from '@nestjs/common';
import { SyncModule } from '../sync/sync.module.js';
import { OpeningBalanceSyncHandler, OpeningStockSyncHandler } from './opening-sync.handler.js';
import { OpeningController } from './opening.controller.js';
import { OpeningService } from './opening.service.js';

/** Unpaid bills and cash and bank balances brought over from a company's old books. */
@Module({
  imports: [SyncModule],
  controllers: [OpeningController],
  providers: [OpeningService, OpeningBalanceSyncHandler, OpeningStockSyncHandler],
  exports: [OpeningService],
})
export class OpeningModule {}
