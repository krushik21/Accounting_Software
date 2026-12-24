import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import type { Prisma, SyncJob } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SyncRegistry } from '../sync/sync.registry.js';
import type { SyncHandler, SyncStatusChange } from '../sync/sync.types.js';
import { JOURNAL_ENTITY } from './journals.service.js';

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** Posts or cancels a journal entry in accounting. */
@Injectable()
export class JournalSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = JOURNAL_ENTITY;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: SyncRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    const row = await this.prisma.journalEntry.findUnique({
      where: { id: job.entityId },
      include: { lines: { orderBy: { lineNo: 'asc' } }, reversalOf: { select: { erpName: true } } },
    });
    if (!row || (row.status !== 'SUBMITTED' && row.status !== 'CANCELLED')) return undefined;
    const res = await engine.request<{ erpName: string | null }>(
      'PUT',
      `/journal-entries/${row.id}`,
      {
        correlationId: job.correlationId ?? job.id,
        tenantId: job.tenantId,
        actingUserId: job.createdById ?? undefined,
        idempotencyKey: job.idempotencyKey,
      },
      {
        erpName: row.erpName,
        code: row.code,
        postingDate: day(row.postingDate),
        kind: row.kind,
        narration: row.narration,
        referenceNo: row.referenceNo,
        referenceDate: day(row.referenceDate),
        status: row.status,
        reversalOf: row.reversalOf?.erpName ?? null,
        lines: row.lines.map((l) => ({
          account: l.accountName,
          debit: Number(l.debit),
          credit: Number(l.credit),
          note: l.note,
        })),
      },
    );
    if (res.erpName)
      await this.prisma.journalEntry.update({ where: { id: row.id }, data: { erpName: res.erpName } });
    return res;
  }

  async applyStatus(tx: Prisma.TransactionClient, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpName?: string | null } | undefined;
    await tx.journalEntry.updateMany({
      where: { id: change.entityId },
      data: {
        syncStatus: change.status,
        syncError: change.error,
        ...(r?.erpName ? { erpName: r.erpName } : {}),
      },
    });
  }
}
