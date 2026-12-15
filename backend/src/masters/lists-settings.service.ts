import { HttpStatus, Injectable } from '@nestjs/common';
import { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import type { RequestContext } from '../auth/auth.service.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import {
  Prisma,
  type Company,
  type CompanySettings,
  type MasterListEntry,
  type MasterListType,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OutboxService } from '../sync/outbox.service.js';
import { SyncWorkerService } from '../sync/sync-worker.service.js';
import type {
  CreateListEntryDto,
  ListTypeParam,
  UpdateListEntryDto,
  UpdateSettingsDto,
} from './dto/masters.dto.js';
import { LIST_ENTRY_ENTITY, MASTER_UPSERT, SETTINGS_ENTITY } from './masters-sync.handler.js';

type Tx = Prisma.TransactionClient;

/** Root group in ERPNext that new entries go under (one level in the first release). */
export const LIST_ROOTS: Partial<Record<MasterListType, string>> = {
  CUSTOMER_GROUP: 'All Customer Groups',
  SUPPLIER_GROUP: 'All Supplier Groups',
  ITEM_GROUP: 'All Item Groups',
  TERRITORY: 'All Territories',
};
/** Kept only in our app (ADR-017): never sent to accounting. */
const LOCAL_ONLY: MasterListType[] = ['WAREHOUSE'];

export interface SettingsView {
  bankTransferAccountId: string | null;
  chequeAccountId: string | null;
  upiAccountId: string | null;
  defaultCustomerGroupId: string | null;
  defaultTerritoryId: string | null;
  syncStatus: string;
  syncError: string | null;
  updatedAt: Date | null;
}

/**
 * Lists and sales defaults (REQ-MST-005) and payment modes (REQ-MST-003). Same standard as the other
 * masters: saved here with a sync job (ADR-007), sent to accounting by the worker.
 */
@Injectable()
export class ListsSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly worker: SyncWorkerService,
    private readonly engine: AccountingEngineClient,
  ) {}

  // ---------------- lists (REQ-MST-005) ----------------

  list(type: ListTypeParam): Promise<MasterListEntry[]> {
    return this.prisma.masterListEntry.findMany({
      where: { listType: type },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
  }

  async create(actorId: string, type: ListTypeParam, dto: CreateListEntryDto, ctx: RequestContext) {
    const company = await this.readyCompany();
    if (dto.wholeNumberOnly !== undefined && type !== 'UOM')
      throw invalid('wholeNumberOnly', 'only units have this setting');
    const local = LOCAL_ONLY.includes(type);
    const row = await this.write(async (tx) => {
      const created = await tx.masterListEntry.create({
        data: {
          companyId: company.id,
          listType: type,
          name: dto.name,
          parentName: LIST_ROOTS[type] ?? null,
          wholeNumberOnly: type === 'UOM' ? !!dto.wholeNumberOnly : false,
          origin: 'ADDED',
          createdById: actorId,
          ...(local ? { syncStatus: 'SUCCESS' as const } : {}),
        },
      });
      return local ? created : this.enqueueEntry(tx, created, actorId, ctx);
    }, `"${dto.name}" already exists in this list`);
    if (!local) this.worker.nudge();
    return row;
  }

  async update(
    actorId: string,
    type: ListTypeParam,
    id: string,
    dto: UpdateListEntryDto,
    ctx: RequestContext,
  ) {
    if (dto.wholeNumberOnly !== undefined && type !== 'UOM')
      throw invalid('wholeNumberOnly', 'only units have this setting');
    const row = await this.write(async (tx) => {
      const current = await this.requireEntry(tx, type, id);
      if (dto.isActive === false) {
        const used = await tx.companySettings.count({
          where: { OR: [{ defaultCustomerGroupId: id }, { defaultTerritoryId: id }] },
        });
        if (used) throw conflict('This entry is a sales default: choose another default first');
      }
      const updated = await tx.masterListEntry.update({
        where: { id: current.id },
        data: {
          ...(dto.wholeNumberOnly !== undefined ? { wholeNumberOnly: dto.wholeNumberOnly } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      return LOCAL_ONLY.includes(type) ? updated : this.enqueueEntry(tx, updated, actorId, ctx);
    });
    this.worker.nudge();
    return row;
  }

  async retryEntry(type: ListTypeParam, id: string) {
    await this.requireEntry(this.prisma, type, id);
    await this.retry(LIST_ENTRY_ENTITY, id);
    return this.requireEntry(this.prisma, type, id);
  }

  /**
   * Copies the groups, territories and units accounting already has (ERPNext's own defaults) into
   * our lists once, so the API lists everything. Existing names are left as they are.
   */
  async importDefaults(ctx: RequestContext): Promise<{ imported: Record<string, number> }> {
    const company = await this.readyCompany();
    const found = await this.engine.request<
      Record<string, { name: string; wholeNumberOnly?: boolean }[]>
    >('GET', '/masters/lists/defaults', {
      correlationId: ctx.correlationId ?? 'lists-import',
      tenantId: company.id,
    });
    const imported: Record<string, number> = {};
    for (const type of Object.keys(LIST_ROOTS).concat('UOM') as MasterListType[]) {
      const rows = found[type] ?? [];
      const r = await this.prisma.masterListEntry.createMany({
        data: rows.map((e) => ({
          companyId: company.id,
          listType: type,
          name: e.name,
          parentName: LIST_ROOTS[type] ?? null,
          wholeNumberOnly: type === 'UOM' ? !!e.wholeNumberOnly : false,
          origin: 'ERPNEXT_DEFAULT' as const,
          erpName: e.name,
          syncStatus: 'SUCCESS' as const,
        })),
        skipDuplicates: true,
      });
      imported[type] = r.count;
    }
    return { imported };
  }

  // ---------------- settings (REQ-MST-003, 005) ----------------

  async getSettings(): Promise<SettingsView> {
    const company = await this.requireCompany();
    const s = await this.prisma.companySettings.findUnique({ where: { companyId: company.id } });
    return toView(s);
  }

  async updateSettings(actorId: string, dto: UpdateSettingsDto, ctx: RequestContext) {
    const company = await this.readyCompany();
    const saved = await this.write(async (tx) => {
      const current = await tx.companySettings.findUnique({ where: { companyId: company.id } });
      // Payment modes not chosen yet use the default bank account (REQ-MST-003).
      const defaultBank = await tx.companyBankAccount.findFirst({
        where: { companyId: company.id, isDefault: true },
      });
      const pick = (given: string | undefined, now: string | null | undefined) =>
        given ?? now ?? defaultBank?.id ?? null;
      const banks = {
        bankTransferAccountId: pick(dto.bankTransferAccountId, current?.bankTransferAccountId),
        chequeAccountId: pick(dto.chequeAccountId, current?.chequeAccountId),
        upiAccountId: pick(dto.upiAccountId, current?.upiAccountId),
      };
      for (const [field, id] of Object.entries(banks))
        if (id) await this.requireSyncedBank(tx, field, id);
      const groupId = dto.defaultCustomerGroupId ?? current?.defaultCustomerGroupId ?? null;
      const territoryId = dto.defaultTerritoryId ?? current?.defaultTerritoryId ?? null;
      if (groupId)
        await this.requireSyncedEntry(tx, 'defaultCustomerGroupId', 'CUSTOMER_GROUP', groupId);
      if (territoryId)
        await this.requireSyncedEntry(tx, 'defaultTerritoryId', 'TERRITORY', territoryId);
      const data = {
        ...banks,
        defaultCustomerGroupId: groupId,
        defaultCustomerGroupType: groupId ? ('CUSTOMER_GROUP' as const) : null,
        defaultTerritoryId: territoryId,
        defaultTerritoryType: territoryId ? ('TERRITORY' as const) : null,
        updatedById: actorId,
      };
      const row = await tx.companySettings.upsert({
        where: { companyId: company.id },
        create: { companyId: company.id, ...data },
        update: data,
      });
      await this.outbox.enqueue(tx, {
        tenantId: company.id,
        entityType: SETTINGS_ENTITY,
        entityId: company.id,
        operation: MASTER_UPSERT,
        payload: await this.settingsPayload(tx, row),
        correlationId: ctx.correlationId,
        createdById: actorId,
        coalesce: true,
      });
      const s = await headStatus(tx, SETTINGS_ENTITY, company.id);
      return tx.companySettings.update({ where: { companyId: company.id }, data: s });
    });
    this.worker.nudge();
    return toView(saved);
  }

  async retrySettings() {
    const company = await this.requireCompany();
    await this.retry(SETTINGS_ENTITY, company.id);
    return this.getSettings();
  }

  // ---------------- helpers ----------------

  /** Full state for accounting: ledger / record names, never our ids. */
  private async settingsPayload(tx: Tx, s: CompanySettings): Promise<Prisma.InputJsonObject> {
    const ledger = async (id: string | null) =>
      id ? ((await tx.companyBankAccount.findUnique({ where: { id } }))?.erpLedger ?? null) : null;
    const erp = async (id: string | null) =>
      id ? ((await tx.masterListEntry.findUnique({ where: { id } }))?.erpName ?? null) : null;
    return {
      paymentModes: {
        bankTransfer: await ledger(s.bankTransferAccountId),
        cheque: await ledger(s.chequeAccountId),
        upi: await ledger(s.upiAccountId),
      },
      salesDefaults: {
        customerGroup: await erp(s.defaultCustomerGroupId),
        territory: await erp(s.defaultTerritoryId),
      },
    };
  }

  private async requireSyncedBank(tx: Tx, field: string, id: string) {
    const b = await tx.companyBankAccount.findUnique({ where: { id } });
    if (!b) throw invalid(field, 'no such bank account');
    if (!b.isActive) throw invalid(field, 'this bank account is disabled');
    if (!b.erpLedger)
      throw conflict(`Bank account "${b.accountName}" is not in accounting yet: wait for its sync`);
  }

  private async requireSyncedEntry(tx: Tx, field: string, type: MasterListType, id: string) {
    const e = await tx.masterListEntry.findUnique({ where: { id } });
    if (!e || e.listType !== type)
      throw invalid(field, `no such ${type.toLowerCase().replace('_', ' ')}`);
    if (!e.isActive) throw invalid(field, `"${e.name}" is disabled`);
    if (!e.erpName) throw conflict(`"${e.name}" is not in accounting yet: wait for its sync`);
  }

  private async enqueueEntry(tx: Tx, e: MasterListEntry, actorId: string, ctx: RequestContext) {
    await this.outbox.enqueue(tx, {
      tenantId: e.companyId,
      entityType: LIST_ENTRY_ENTITY,
      entityId: e.id,
      operation: MASTER_UPSERT,
      payload: {
        listType: e.listType,
        name: e.name,
        parentName: e.parentName,
        wholeNumberOnly: e.wholeNumberOnly,
        isActive: e.isActive,
      },
      correlationId: ctx.correlationId,
      createdById: actorId,
      coalesce: true,
    });
    const s = await headStatus(tx, LIST_ENTRY_ENTITY, e.id);
    return tx.masterListEntry.update({ where: { id: e.id }, data: s });
  }

  private async requireEntry(db: Tx | PrismaService, type: MasterListType, id: string) {
    const e = await db.masterListEntry.findUnique({ where: { id } });
    if (!e || e.listType !== type)
      throw new AppError(ErrorCode.NOT_FOUND, 'List entry not found', HttpStatus.NOT_FOUND);
    return e;
  }

  private async requireCompany(): Promise<Company> {
    const company = await this.prisma.company.findFirst();
    if (!company)
      throw new AppError(
        ErrorCode.NOT_FOUND,
        'No company has been set up yet',
        HttpStatus.NOT_FOUND,
      );
    return company;
  }

  private async readyCompany(): Promise<Company> {
    const company = await this.requireCompany();
    if (!company.accountingReadyAt)
      throw conflict('The company is not ready in accounting yet: wait for its sync to succeed');
    return company;
  }

  private async write<T>(
    fn: (tx: Tx) => Promise<T>,
    duplicateMessage = 'Already exists',
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(fn);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new AppError(ErrorCode.DUPLICATE, duplicateMessage, HttpStatus.CONFLICT);
      throw e;
    }
  }

  private async retry(entityType: string, entityId: string) {
    const jobs = await this.prisma.syncJob.findMany({
      where: { entityType, entityId, status: { in: ['FAILED', 'RETRY_REQUIRED'] } },
      orderBy: { createdAt: 'asc' },
    });
    if (!jobs.length) throw conflict('Nothing to retry: no failed sync for this record');
    for (const j of jobs) await this.worker.retry(j.id);
  }
}

async function headStatus(tx: Tx, entityType: string, entityId: string) {
  const head = await tx.syncJob.findFirst({
    where: { entityType, entityId, status: { not: 'SUCCESS' } },
    orderBy: { createdAt: 'asc' },
  });
  return { syncStatus: head?.status ?? 'PENDING', syncError: head?.lastError ?? null } as const;
}

function toView(s: CompanySettings | null): SettingsView {
  return {
    bankTransferAccountId: s?.bankTransferAccountId ?? null,
    chequeAccountId: s?.chequeAccountId ?? null,
    upiAccountId: s?.upiAccountId ?? null,
    defaultCustomerGroupId: s?.defaultCustomerGroupId ?? null,
    defaultTerritoryId: s?.defaultTerritoryId ?? null,
    syncStatus: s?.syncStatus ?? 'NOT_SET',
    syncError: s?.syncError ?? null,
    updatedAt: s?.updatedAt ?? null,
  };
}

function conflict(message: string): AppError {
  return new AppError(ErrorCode.CONFLICT_STATE, message, HttpStatus.CONFLICT);
}

function invalid(field: string, issue: string): AppError {
  return new AppError(
    ErrorCode.VALIDATION_FAILED,
    `Invalid ${field}`,
    HttpStatus.BAD_REQUEST,
    false,
    [{ field, issue }],
  );
}
