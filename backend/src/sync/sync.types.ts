import type { Prisma, SyncJob, SyncStatus } from '../generated/prisma/client.js';
import type { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';

/**
 * One handler per entity type (e.g. COMPANY). Modules register theirs with SyncRegistry.
 * `send` performs the accounting call; `applyStatus` mirrors the sync status onto the business record.
 */
export interface SyncHandler {
  entityType: string;
  send(job: SyncJob, engine: AccountingEngineClient): Promise<void>;
  applyStatus(
    tx: Prisma.TransactionClient,
    change: { entityId: string; status: SyncStatus; error: string | null; succeededJob?: SyncJob },
  ): Promise<void>;
}

export interface EnqueueInput {
  tenantId: string;
  entityType: string;
  entityId: string;
  operation: string;
  payload: Prisma.InputJsonValue;
  /** Stable key when the same logical operation must never run twice (e.g. company setup). */
  idempotencyKey?: string;
  correlationId?: string | null;
  createdById?: string | null;
  /** Replace the payload of a waiting job for the same entity + operation instead of adding another. */
  coalesce?: boolean;
}
