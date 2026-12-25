import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma, SyncJob } from '../generated/prisma/client.js';

/**
 * Transactional outbox (ADR-007, REQ-ARC-014). Always called with the transaction that saves the
 * business change, so the change and its sync job are stored together or not at all.
 */
@Injectable()
export class OutboxService {
  async enqueue(
    tx: Prisma.TransactionClient,
    input: import('./sync.types.js').EnqueueInput,
  ): Promise<SyncJob> {
    if (input.coalesce || input.replaceFailed) {
      // A full-record send replaces one that failed: otherwise the failed job holds the queue
      // and the corrected (or cancelled) record waits behind it for ever.
      await tx.syncJob.deleteMany({
        where: {
          entityType: input.entityType,
          entityId: input.entityId,
          operation: input.operation,
          status: 'FAILED',
        },
      });
    }
    if (input.coalesce) {
      const waiting = await tx.syncJob.findFirst({
        where: {
          entityType: input.entityType,
          entityId: input.entityId,
          operation: input.operation,
          status: 'PENDING',
        },
        orderBy: { createdAt: 'desc' },
      });
      if (waiting) {
        return tx.syncJob.update({
          where: { id: waiting.id },
          data: {
            payload: input.payload,
            correlationId: input.correlationId ?? waiting.correlationId,
          },
        });
      }
    }
    const id = randomUUID();
    return tx.syncJob.create({
      data: {
        id,
        tenantId: input.tenantId,
        entityType: input.entityType,
        entityId: input.entityId,
        operation: input.operation,
        payload: input.payload,
        idempotencyKey: input.idempotencyKey ?? `${input.operation}:${input.entityId}:${id}`,
        correlationId: input.correlationId ?? null,
        createdById: input.createdById ?? null,
      },
    });
  }
}
