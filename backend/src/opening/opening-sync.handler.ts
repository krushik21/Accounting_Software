import { HttpStatus, Injectable, OnModuleInit } from '@nestjs/common';
import type { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import type { Prisma, SyncJob } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SyncRegistry } from '../sync/sync.registry.js';
import type { SyncHandler, SyncStatusChange } from '../sync/sync.types.js';

export const OPENING_BALANCE_ENTITY = 'OPENING_BALANCE';
export const OPENING_STOCK_ENTITY = 'OPENING_STOCK';
export const OPENING_UPSERT = 'UPSERT';

/** Sends an opening cash or bank balance to accounting. */
@Injectable()
export class OpeningBalanceSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = OPENING_BALANCE_ENTITY;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: SyncRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    const row = await this.prisma.openingBalance.findUnique({
      where: { id: job.entityId },
      include: { bankAccount: true },
    });
    // Cancelled before it ever reached accounting: nothing to cancel there.
    if (!row || (row.status === 'CANCELLED' && !row.erpName)) return undefined;
    if (row.bankAccount && !row.bankAccount.erpLedger)
      throw new AppError(
        ErrorCode.ACCOUNTING_ENGINE_ERROR,
        `Waiting for bank account "${row.bankAccount.accountName}" to reach accounting`,
        HttpStatus.SERVICE_UNAVAILABLE,
        true,
      );
    const res = await engine.request<{ erpName: string }>(
      'PUT',
      `/opening-balances/${row.id}`,
      {
        correlationId: job.correlationId ?? job.id,
        tenantId: job.tenantId,
        actingUserId: job.createdById ?? undefined,
        idempotencyKey: job.idempotencyKey,
      },
      {
        erpName: row.erpName,
        code: row.code,
        asOnDate: row.asOnDate.toISOString().slice(0, 10),
        bankLedger: row.bankAccount?.erpLedger ?? null,
        amount: Number(row.amount),
        status: row.status,
      },
    );
    await this.prisma.openingBalance.update({ where: { id: row.id }, data: { erpName: res.erpName } });
    return res;
  }

  async applyStatus(tx: Prisma.TransactionClient, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpName?: string } | undefined;
    await tx.openingBalance.updateMany({
      where: { id: change.entityId },
      data: {
        syncStatus: change.status,
        syncError: change.error,
        ...(r?.erpName ? { erpName: r.erpName } : {}),
      },
    });
  }
}

/** Sends the value of an opening stock line to accounting. The quantity stays with us. */
@Injectable()
export class OpeningStockSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = OPENING_STOCK_ENTITY;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: SyncRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    const row = await this.prisma.openingStock.findUnique({ where: { id: job.entityId } });
    // Cancelled before it ever reached accounting: nothing to cancel there.
    if (!row || (row.status === 'CANCELLED' && !row.erpName)) return undefined;
    const res = await engine.request<{ erpName: string }>(
      'PUT',
      `/opening-balances/${row.id}`,
      {
        correlationId: job.correlationId ?? job.id,
        tenantId: job.tenantId,
        actingUserId: job.createdById ?? undefined,
        idempotencyKey: job.idempotencyKey,
      },
      {
        erpName: row.erpName,
        code: row.code,
        asOnDate: row.asOnDate.toISOString().slice(0, 10),
        stock: true,
        amount: Number(row.amount),
        status: row.status,
      },
    );
    await this.prisma.openingStock.update({ where: { id: row.id }, data: { erpName: res.erpName } });
    return res;
  }

  async applyStatus(tx: Prisma.TransactionClient, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpName?: string } | undefined;
    await tx.openingStock.updateMany({
      where: { id: change.entityId },
      data: {
        syncStatus: change.status,
        syncError: change.error,
        ...(r?.erpName ? { erpName: r.erpName } : {}),
      },
    });
  }
}
