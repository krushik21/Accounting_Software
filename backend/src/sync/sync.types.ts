import type { Prisma, SyncJob, SyncStatus } from '../generated/prisma/client.js';
import type { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';

/**
 * One handler per entity type (e.g. COMPANY). Modules register theirs with SyncRegistry.
 * `send` performs the accounting call and may return the engine's reply (e.g. the names ERPNext gave
 * the documents); `applyStatus` mirrors the sync status onto the business record and, on success,
 * receives that reply as `result` so it can store those names.
 */
export interface SyncHandler {
  entityType: string;
  send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown>;
  applyStatus(tx: Prisma.TransactionClient, change: SyncStatusChange): Promise<void>;
}

export interface SyncStatusChange {
  entityId: string;
  status: SyncStatus;
  error: string | null;
  /** Set only when this change is the success of a job. */
  succeededJob?: SyncJob;
  /** What `send` returned for `succeededJob`. */
  result?: unknown;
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
  /** The job sends the whole record, so it takes the place of one that failed instead of waiting behind it. */
  replaceFailed?: boolean;
}
