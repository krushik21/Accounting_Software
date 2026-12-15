import { Injectable, OnModuleInit } from '@nestjs/common';
import type { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import type { Prisma, SyncJob } from '../generated/prisma/client.js';
import { SyncRegistry } from '../sync/sync.registry.js';
import type { SyncHandler, SyncStatusChange } from '../sync/sync.types.js';

export const BANK_ACCOUNT_ENTITY = 'BANK_ACCOUNT';
export const PAYMENT_TERMS_ENTITY = 'PAYMENT_TERMS';
export const MASTER_UPSERT = 'UPSERT';

function ctxOf(job: SyncJob) {
  return {
    correlationId: job.correlationId ?? job.id,
    tenantId: job.tenantId,
    actingUserId: job.createdById ?? undefined,
    idempotencyKey: job.idempotencyKey,
  };
}

/** Sends a company bank account to accounting and stores the ledger / bank account names it got (REQ-MST-002). */
@Injectable()
export class BankAccountSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = BANK_ACCOUNT_ENTITY;
  constructor(private readonly registry: SyncRegistry) {}
  onModuleInit(): void {
    this.registry.register(this);
  }

  send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    return engine.request('PUT', `/masters/bank-accounts/${job.entityId}`, ctxOf(job), job.payload);
  }

  async applyStatus(tx: Prisma.TransactionClient, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpLedger?: string; erpBankAccount?: string } | undefined;
    await tx.companyBankAccount.update({
      where: { id: change.entityId },
      data: {
        syncStatus: change.status,
        syncError: change.error,
        ...(r?.erpLedger ? { erpLedger: r.erpLedger } : {}),
        ...(r?.erpBankAccount ? { erpBankAccount: r.erpBankAccount } : {}),
      },
    });
  }
}

/** Sends a payment terms template to accounting (REQ-MST-004). */
@Injectable()
export class PaymentTermsSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = PAYMENT_TERMS_ENTITY;
  constructor(private readonly registry: SyncRegistry) {}
  onModuleInit(): void {
    this.registry.register(this);
  }

  send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    return engine.request('PUT', `/masters/payment-terms/${job.entityId}`, ctxOf(job), job.payload);
  }

  async applyStatus(tx: Prisma.TransactionClient, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpName?: string } | undefined;
    await tx.paymentTermsTemplate.update({
      where: { id: change.entityId },
      data: {
        syncStatus: change.status,
        syncError: change.error,
        ...(r?.erpName ? { erpName: r.erpName } : {}),
      },
    });
  }
}

export const LIST_ENTRY_ENTITY = 'LIST_ENTRY';
export const SETTINGS_ENTITY = 'COMPANY_SETTINGS';

/** Sends a group / territory / unit to accounting (REQ-MST-005). */
@Injectable()
export class ListEntrySyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = LIST_ENTRY_ENTITY;
  constructor(private readonly registry: SyncRegistry) {}
  onModuleInit(): void {
    this.registry.register(this);
  }

  send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    const p = job.payload as { listType: string };
    return engine.request(
      'PUT',
      `/masters/lists/${p.listType}/${job.entityId}`,
      ctxOf(job),
      job.payload,
    );
  }

  async applyStatus(tx: Prisma.TransactionClient, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpName?: string } | undefined;
    await tx.masterListEntry.update({
      where: { id: change.entityId },
      data: {
        syncStatus: change.status,
        syncError: change.error,
        ...(r?.erpName ? { erpName: r.erpName } : {}),
      },
    });
  }
}

/** Sends the company settings (payment modes, sales defaults; later business rules) to accounting. */
@Injectable()
export class SettingsSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = SETTINGS_ENTITY;
  constructor(private readonly registry: SyncRegistry) {}
  onModuleInit(): void {
    this.registry.register(this);
  }

  send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    return engine.request('PUT', '/masters/settings', ctxOf(job), job.payload);
  }

  async applyStatus(tx: Prisma.TransactionClient, change: SyncStatusChange): Promise<void> {
    await tx.companySettings.update({
      where: { companyId: change.entityId },
      data: { syncStatus: change.status, syncError: change.error },
    });
  }
}
