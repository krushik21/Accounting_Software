import { HttpStatus, Injectable } from '@nestjs/common';
import type { RequestContext } from '../auth/auth.service.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { Prisma, type Company } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OutboxService } from '../sync/outbox.service.js';
import { SyncWorkerService } from '../sync/sync-worker.service.js';
import {
  ITEM_ATTRIBUTE_ENTITY,
  ITEM_ENTITY,
  ITEM_UPSERT,
  attributePayload,
  itemPayload,
} from './items-sync.handler.js';
import { selectedCompany } from '../common/company-context.js';

export type Tx = Prisma.TransactionClient;

export function conflict(message: string): AppError {
  return new AppError(ErrorCode.CONFLICT_STATE, message, HttpStatus.CONFLICT);
}

export function invalid(field: string, issue: string): AppError {
  return new AppError(
    ErrorCode.VALIDATION_FAILED,
    `Invalid ${field}`,
    HttpStatus.BAD_REQUEST,
    false,
    [{ field, issue }],
  );
}

export function notFound(what: string): AppError {
  return new AppError(ErrorCode.NOT_FOUND, `${what} not found`, HttpStatus.NOT_FOUND);
}

/**
 * Shared plumbing of the item services: the ready company, transactions with duplicate mapping,
 * queueing sync jobs (ADR-007) and admin retry.
 */
@Injectable()
export class ItemsSync {
  constructor(
    readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    readonly worker: SyncWorkerService,
  ) {}

  /** Items are sent to the company in accounting, so it must be set up there first. */
  async readyCompany(): Promise<Company> {
    const company = await selectedCompany(this.prisma);
    if (!company) throw notFound('Company (none set up yet)');
    if (!company.accountingReadyAt)
      throw conflict('The company is not ready in accounting yet: wait for its sync to succeed');
    return company;
  }

  async write<T>(fn: (tx: Tx) => Promise<T>, duplicateMessage = 'Already exists'): Promise<T> {
    try {
      return await this.prisma.$transaction(fn, { timeout: 30_000 });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new AppError(ErrorCode.DUPLICATE, duplicateMessage, HttpStatus.CONFLICT);
      throw e;
    }
  }

  async enqueueItem(tx: Tx, itemId: string, actorId: string, ctx: RequestContext): Promise<void> {
    const item = await tx.item.findUniqueOrThrow({ where: { id: itemId } });
    await this.outbox.enqueue(tx, {
      tenantId: item.companyId,
      entityType: ITEM_ENTITY,
      entityId: item.id,
      operation: ITEM_UPSERT,
      payload: await itemPayload(tx, item.id),
      correlationId: ctx.correlationId,
      createdById: actorId,
      coalesce: true,
    });
    await tx.item.update({
      where: { id: item.id },
      data: await headStatus(tx, ITEM_ENTITY, item.id),
    });
  }

  async enqueueAttribute(tx: Tx, id: string, actorId: string, ctx: RequestContext): Promise<void> {
    const a = await tx.itemAttribute.findUniqueOrThrow({ where: { id } });
    await this.outbox.enqueue(tx, {
      tenantId: a.companyId,
      entityType: ITEM_ATTRIBUTE_ENTITY,
      entityId: a.id,
      operation: ITEM_UPSERT,
      payload: await attributePayload(tx, a.id),
      correlationId: ctx.correlationId,
      createdById: actorId,
      coalesce: true,
    });
    await tx.itemAttribute.update({
      where: { id: a.id },
      data: await headStatus(tx, ITEM_ATTRIBUTE_ENTITY, a.id),
    });
  }

  async retry(entityType: string, entityId: string): Promise<void> {
    const jobs = await this.prisma.syncJob.findMany({
      where: { entityType, entityId, status: { in: ['FAILED', 'RETRY_REQUIRED'] } },
      orderBy: { createdAt: 'asc' },
    });
    if (!jobs.length) throw conflict('Nothing to retry: no failed sync for this record');
    for (const j of jobs) await this.worker.retry(j.id);
  }
}

/** Record status = its oldest unfinished job (same rule as the worker). */
export async function headStatus(tx: Tx, entityType: string, entityId: string) {
  const head = await tx.syncJob.findFirst({
    where: { entityType, entityId, status: { not: 'SUCCESS' } },
    orderBy: { createdAt: 'asc' },
  });
  return { syncStatus: head?.status ?? 'PENDING', syncError: head?.lastError ?? null } as const;
}
