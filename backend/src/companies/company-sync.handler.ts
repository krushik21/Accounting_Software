import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import type { Env } from '../config/env.schema.js';
import type { Prisma, SyncJob, SyncStatus } from '../generated/prisma/client.js';
import { SyncRegistry } from '../sync/sync.registry.js';
import type { SyncHandler } from '../sync/sync.types.js';

export const COMPANY_ENTITY = 'COMPANY';
export const COMPANY_SETUP = 'COMPANY_SETUP';
export const COMPANY_CONTACT_UPDATE = 'COMPANY_CONTACT_UPDATE';

/** Sends company jobs to the Wrapper and mirrors their status onto the company (REQ-COM-001, 006, 007). */
@Injectable()
export class CompanySyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = COMPANY_ENTITY;

  constructor(
    private readonly registry: SyncRegistry,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<void> {
    const ctx = {
      correlationId: job.correlationId ?? job.id,
      tenantId: job.tenantId,
      actingUserId: job.createdById ?? undefined,
      idempotencyKey: job.idempotencyKey,
    };
    if (job.operation === COMPANY_SETUP) {
      // The first company on a new ERPNext site also runs ERPNext's first-time setup: allow minutes.
      await engine.request(
        'POST',
        '/companies',
        {
          ...ctx,
          timeoutMs: this.config.get('ACCOUNTING_ENGINE_SETUP_TIMEOUT_MS', { infer: true }),
        },
        job.payload,
      );
    } else if (job.operation === COMPANY_CONTACT_UPDATE) {
      await engine.request('PUT', '/companies/current/contact', ctx, job.payload);
    } else {
      throw new Error(`Unknown company operation ${job.operation}`);
    }
  }

  async applyStatus(
    tx: Prisma.TransactionClient,
    change: { entityId: string; status: SyncStatus; error: string | null; succeededJob?: SyncJob },
  ): Promise<void> {
    await tx.company.update({
      where: { id: change.entityId },
      data: {
        syncStatus: change.status,
        syncError: change.error,
        ...(change.succeededJob?.operation === COMPANY_SETUP
          ? { accountingReadyAt: new Date() }
          : {}),
      },
    });
  }
}
