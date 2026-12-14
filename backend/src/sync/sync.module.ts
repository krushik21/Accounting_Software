import { Global, Module } from '@nestjs/common';
import { AccountingEngineModule } from '../accounting-engine/accounting-engine.module.js';
import { OutboxService } from './outbox.service.js';
import { SyncJobsController } from './sync-jobs.controller.js';
import { SyncRegistry } from './sync.registry.js';
import { SyncWorkerService } from './sync-worker.service.js';

@Global()
@Module({
  imports: [AccountingEngineModule],
  controllers: [SyncJobsController],
  providers: [OutboxService, SyncRegistry, SyncWorkerService],
  exports: [OutboxService, SyncRegistry, SyncWorkerService],
})
export class SyncModule {}
