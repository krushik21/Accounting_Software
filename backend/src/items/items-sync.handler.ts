import { HttpStatus, Injectable, OnModuleInit } from '@nestjs/common';
import type { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import type { Prisma, SyncJob } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SyncRegistry } from '../sync/sync.registry.js';
import type { SyncHandler, SyncStatusChange } from '../sync/sync.types.js';

export const ITEM_ENTITY = 'ITEM';
export const ITEM_ATTRIBUTE_ENTITY = 'ITEM_ATTRIBUTE';
export const ITEM_UPSERT = 'UPSERT';

type Tx = Prisma.TransactionClient;

function ctxOf(job: SyncJob) {
  return {
    correlationId: job.correlationId ?? job.id,
    tenantId: job.tenantId,
    actingUserId: job.createdById ?? undefined,
    idempotencyKey: job.idempotencyKey,
  };
}

const num = (d: Prisma.Decimal | null) => (d === null ? null : Number(d));

/** Full state of an option as the Wrapper needs it (REQ-ITM-003). */
export async function attributePayload(tx: Tx, id: string): Promise<Prisma.InputJsonObject> {
  const a = await tx.itemAttribute.findUniqueOrThrow({
    where: { id },
    include: { values: { orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }] } },
  });
  return {
    name: a.name,
    isNumeric: a.isNumeric,
    fromRange: num(a.fromRange),
    toRange: num(a.toRange),
    increment: num(a.increment),
    values: a.values.map((v) => ({ value: v.value, abbreviation: v.abbreviation })),
    isActive: a.isActive,
  };
}

/**
 * Full state of an item as ERPNext gets it (REQ-ITM-010, ADR-017): non-stock, HSN, GST rows from the
 * HSN rate list. Units, prices and lots are not sent (they stay in our app).
 */
export async function itemPayload(tx: Tx, id: string): Promise<Prisma.InputJsonObject> {
  const i = await tx.item.findUniqueOrThrow({
    where: { id },
    include: {
      itemGroup: true,
      stockUom: true,
      hsnCode: { include: { rates: { orderBy: [{ validFrom: 'asc' }, { minNetRate: 'asc' }] } } },
      variantOf: true,
      attributes: { include: { attribute: true }, orderBy: { sortOrder: 'asc' } },
    },
  });
  return {
    itemCode: i.itemCode,
    itemName: i.itemName,
    description: i.description,
    itemType: i.itemType,
    itemGroup: i.itemGroup.erpName ?? i.itemGroup.name,
    stockUom: i.stockUom.erpName ?? i.stockUom.name,
    hsnCode: i.hsnCode.code,
    hsnDescription: i.hsnCode.description,
    canBuy: i.canBuy,
    canSell: i.canSell,
    isActive: i.isActive,
    hasVariants: i.hasVariants,
    variantOf: i.variantOf?.itemCode ?? null,
    attributes: i.attributes.map((l) => ({ attribute: l.attribute.name, value: l.value })),
    taxes: i.hsnCode.rates.map((r) => ({
      validFrom: r.validFrom.toISOString().slice(0, 10),
      minNetRate: Number(r.minNetRate),
      maxNetRate: num(r.maxNetRate),
      gstRate: Number(r.gstRate),
      gstTreatment: r.gstTreatment,
    })),
  };
}

/** Sends a variant option to accounting as an Item Attribute (REQ-ITM-003, 010). */
@Injectable()
export class ItemAttributeSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = ITEM_ATTRIBUTE_ENTITY;
  constructor(private readonly registry: SyncRegistry) {}
  onModuleInit(): void {
    this.registry.register(this);
  }

  send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    return engine.request('PUT', `/item-attributes/${job.entityId}`, ctxOf(job), job.payload);
  }

  async applyStatus(tx: Tx, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpName?: string | null } | undefined;
    await tx.itemAttribute.update({
      where: { id: change.entityId },
      data: {
        syncStatus: change.status,
        syncError: change.error,
        ...(r?.erpName ? { erpName: r.erpName } : {}),
      },
    });
  }
}

/**
 * Sends an item to accounting (REQ-ITM-010). Main items must be there before their variants, and
 * options (with the values used) before the items using them: until then the job waits and retries.
 */
@Injectable()
export class ItemSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = ITEM_ENTITY;
  constructor(
    private readonly registry: SyncRegistry,
    private readonly prisma: PrismaService,
  ) {}
  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    await this.assertDependenciesSynced(job);
    return engine.request('PUT', `/items/${job.entityId}`, ctxOf(job), job.payload);
  }

  async applyStatus(tx: Tx, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpName?: string } | undefined;
    await tx.item.update({
      where: { id: change.entityId },
      data: {
        syncStatus: change.status,
        syncError: change.error,
        ...(r?.erpName ? { erpName: r.erpName } : {}),
      },
    });
  }

  private async assertDependenciesSynced(job: SyncJob): Promise<void> {
    const item = await this.prisma.item.findUnique({
      where: { id: job.entityId },
      include: { variantOf: true, attributes: { include: { attribute: true } } },
    });
    if (!item) return;
    const waiting: string[] = [];
    if (item.variantOf && !item.variantOf.erpName)
      waiting.push(`main item ${item.variantOf.itemCode}`);
    for (const l of item.attributes)
      if (!l.attribute.erpName || l.attribute.syncStatus !== 'SUCCESS')
        waiting.push(`option ${l.attribute.name}`);
    if (waiting.length)
      throw new AppError(
        ErrorCode.DEPENDENCY_PENDING,
        `Waiting for ${waiting.join(', ')} to reach accounting`,
        HttpStatus.CONFLICT,
        true,
      );
  }
}
