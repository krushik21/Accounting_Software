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
import { selectedCompany } from '../common/company-context.js';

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
  poRequiredForPurchaseInvoice: boolean | null;
  soRequiredForSalesInvoice: boolean | null;
  supplierBillNoUnique: boolean | null;
  negativeStockAllowed: boolean;
  booksLockedUntil: string | null;
  gstRoundOffPerComponent: boolean;
  billQtyTolerancePercent: number;
  receiptQtyTolerancePercent: number;
  deliveryQtyTolerancePercent: number;
  termsAndConditions: string | null;
  msmeUdyamNo: string | null;
  lutNo: string | null;
  printBankAccountId: string | null;
  logoFile: string | null;
  signatureFile: string | null;
  syncStatus: string;
  syncError: string | null;
  updatedAt: Date | null;
}

export interface UploadedImageFile {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
  size: number;
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg']);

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
      await this.refuseCustomerName(tx, type, dto.name);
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
      if (dto.name !== undefined && dto.name !== current.name) {
        // Accounting knows a synced entry by its name, so only one it never took can be renamed.
        if (current.erpName !== null || current.syncStatus !== 'FAILED')
          throw conflict('Only an entry that failed to reach accounting can be renamed');
        await this.refuseCustomerName(tx, type, dto.name);
      }
      const updated = await tx.masterListEntry.update({
        where: { id: current.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.wholeNumberOnly !== undefined ? { wholeNumberOnly: dto.wholeNumberOnly } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      return LOCAL_ONLY.includes(type) ? updated : this.enqueueEntry(tx, updated, actorId, ctx);
    }, `"${dto.name}" already exists in this list`);
    this.worker.nudge();
    return row;
  }

  /** Removes an entry that accounting refused. One that reached accounting is disabled instead. */
  async remove(type: ListTypeParam, id: string): Promise<{ id: string }> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const entry = await this.requireEntry(tx, type, id);
        if (entry.erpName !== null || entry.syncStatus !== 'FAILED')
          throw conflict('Only an entry that failed to reach accounting can be deleted');
        await tx.syncJob.deleteMany({ where: { entityType: LIST_ENTRY_ENTITY, entityId: id } });
        await tx.masterListEntry.delete({ where: { id } });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003')
        throw conflict('This entry is in use, so it cannot be deleted');
      throw e;
    }
    return { id };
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
      const printBankId =
        dto.printBankAccountId !== undefined
          ? dto.printBankAccountId
          : (current?.printBankAccountId ?? null);
      if (printBankId) await this.requireSyncedBank(tx, 'printBankAccountId', printBankId);

      const data = {
        ...banks,
        defaultCustomerGroupId: groupId,
        defaultCustomerGroupType: groupId ? ('CUSTOMER_GROUP' as const) : null,
        defaultTerritoryId: territoryId,
        defaultTerritoryType: territoryId ? ('TERRITORY' as const) : null,
        ...(dto.poRequiredForPurchaseInvoice !== undefined
          ? { poRequiredForPurchaseInvoice: dto.poRequiredForPurchaseInvoice }
          : {}),
        ...(dto.soRequiredForSalesInvoice !== undefined
          ? { soRequiredForSalesInvoice: dto.soRequiredForSalesInvoice }
          : {}),
        ...(dto.supplierBillNoUnique !== undefined
          ? { supplierBillNoUnique: dto.supplierBillNoUnique }
          : {}),
        ...(dto.gstRoundOffPerComponent !== undefined
          ? { gstRoundOffPerComponent: dto.gstRoundOffPerComponent }
          : {}),
        ...(dto.negativeStockAllowed !== undefined
          ? { negativeStockAllowed: dto.negativeStockAllowed }
          : {}),
        ...(dto.booksLockedUntil !== undefined
          ? { booksLockedUntil: dto.booksLockedUntil ? new Date(dto.booksLockedUntil) : null }
          : {}),
        ...(dto.billQtyTolerancePercent !== undefined
          ? { billQtyTolerancePercent: dto.billQtyTolerancePercent }
          : {}),
        ...(dto.receiptQtyTolerancePercent !== undefined
          ? { receiptQtyTolerancePercent: dto.receiptQtyTolerancePercent }
          : {}),
        ...(dto.deliveryQtyTolerancePercent !== undefined
          ? { deliveryQtyTolerancePercent: dto.deliveryQtyTolerancePercent }
          : {}),
        ...(dto.termsAndConditions !== undefined
          ? { termsAndConditions: dto.termsAndConditions?.trim() || null }
          : {}),
        ...(dto.msmeUdyamNo !== undefined
          ? { msmeUdyamNo: dto.msmeUdyamNo?.trim() || null }
          : {}),
        ...(dto.lutNo !== undefined ? { lutNo: dto.lutNo?.trim() || null } : {}),
        ...(dto.printBankAccountId !== undefined ? { printBankAccountId: printBankId } : {}),
        updatedById: actorId,
      };
      return this.saveAndQueueSettings(tx, company.id, data, actorId, ctx);
    });
    this.worker.nudge();
    return toView(saved);
  }

  /** REQ-MST-008: upload logo or authorised signature PNG/JPG to accounting's File store. */
  async uploadPrintImage(
    actorId: string,
    kind: 'logo' | 'signature',
    file: UploadedImageFile | undefined,
    ctx: RequestContext,
  ): Promise<SettingsView> {
    if (!file) throw invalid('file', 'an image file is required');
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype))
      throw invalid('file', 'only PNG and JPG images are supported');
    if (file.size <= 0 || file.size > MAX_IMAGE_BYTES)
      throw invalid('file', 'image must be between 1 byte and 2 MB');

    const company = await this.readyCompany();
    const { fileUrl } = await this.engine.request<{ fileUrl: string }>(
      'POST',
      '/masters/print-files',
      {
        tenantId: company.id,
        correlationId: ctx.correlationId ?? 'print-file',
        actingUserId: actorId,
      },
      {
        fileName: `${kind}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`.slice(0, 140),
        mimeType: file.mimetype,
        contentBase64: file.buffer.toString('base64'),
      },
    );
    const saved = await this.write((tx) =>
      this.saveAndQueueSettings(
        tx,
        company.id,
        { ...(kind === 'logo' ? { logoFile: fileUrl } : { signatureFile: fileUrl }), updatedById: actorId },
        actorId,
        ctx,
      ),
    );
    this.worker.nudge();
    return toView(saved);
  }

  async retrySettings() {
    const company = await this.requireCompany();
    await this.retry(SETTINGS_ENTITY, company.id);
    return this.getSettings();
  }

  // ---------------- helpers ----------------

  private async saveAndQueueSettings(
    tx: Tx,
    companyId: string,
    data: Record<string, unknown>,
    actorId: string,
    ctx: RequestContext,
  ) {
    const row = await tx.companySettings.upsert({
      where: { companyId },
      create: { companyId, ...data },
      update: data,
    });
    await this.outbox.enqueue(tx, {
      tenantId: companyId,
      entityType: SETTINGS_ENTITY,
      entityId: companyId,
      operation: MASTER_UPSERT,
      payload: await this.settingsPayload(tx, row),
      correlationId: ctx.correlationId,
      createdById: actorId,
      coalesce: true,
    });
    const s = await headStatus(tx, SETTINGS_ENTITY, companyId);
    return tx.companySettings.update({ where: { companyId }, data: s });
  }

  /** Full state for accounting: ledger / record names, never our ids. */
  private async settingsPayload(tx: Tx, s: CompanySettings): Promise<Prisma.InputJsonObject> {
    const ledger = async (id: string | null) =>
      id ? ((await tx.companyBankAccount.findUnique({ where: { id } }))?.erpLedger ?? null) : null;
    const erp = async (id: string | null) =>
      id ? ((await tx.masterListEntry.findUnique({ where: { id } }))?.erpName ?? null) : null;
    const printBank = s.printBankAccountId
      ? await tx.companyBankAccount.findUnique({ where: { id: s.printBankAccountId } })
      : null;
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
      businessRules: {
        poRequiredForPurchaseInvoice: s.poRequiredForPurchaseInvoice,
        soRequiredForSalesInvoice: s.soRequiredForSalesInvoice,
        supplierBillNoUnique: s.supplierBillNoUnique,
        gstRoundOffPerComponent: s.gstRoundOffPerComponent,
        perpetualInventoryOff: true,
      },
      termsAndConditions: s.termsAndConditions,
      printDetails: {
        msmeUdyamNo: s.msmeUdyamNo,
        lutNo: s.lutNo,
        logoFile: s.logoFile,
        signatureEnabled: !!s.signatureFile,
        bankDetails: printBank
          ? {
              bankName: printBank.bankName,
              accountName: printBank.accountName,
              accountNumber: printBank.accountNumber,
              ifsc: printBank.ifsc,
              branch: printBank.branch,
            }
          : null,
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

  /** Accounting refuses a customer group named like a customer. */
  private async refuseCustomerName(tx: Tx, type: MasterListType, name: string) {
    if (type !== 'CUSTOMER_GROUP') return;
    const customer = await tx.customer.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });
    if (customer)
      throw conflict(`A customer is already called "${customer.name}". Use a different name.`);
  }

  private async requireEntry(db: Tx | PrismaService, type: MasterListType, id: string) {
    const e = await db.masterListEntry.findUnique({ where: { id } });
    if (!e || e.listType !== type)
      throw new AppError(ErrorCode.NOT_FOUND, 'List entry not found', HttpStatus.NOT_FOUND);
    return e;
  }

  private async requireCompany(): Promise<Company> {
    const company = await selectedCompany(this.prisma);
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
    poRequiredForPurchaseInvoice: s?.poRequiredForPurchaseInvoice ?? null,
    soRequiredForSalesInvoice: s?.soRequiredForSalesInvoice ?? null,
    supplierBillNoUnique: s?.supplierBillNoUnique ?? null,
    negativeStockAllowed: s?.negativeStockAllowed ?? false,
    booksLockedUntil: s?.booksLockedUntil ? s.booksLockedUntil.toISOString().slice(0, 10) : null,
    gstRoundOffPerComponent: s?.gstRoundOffPerComponent ?? false,
    billQtyTolerancePercent: Number(s?.billQtyTolerancePercent ?? 0),
    receiptQtyTolerancePercent: Number(s?.receiptQtyTolerancePercent ?? 0),
    deliveryQtyTolerancePercent: Number(s?.deliveryQtyTolerancePercent ?? 0),
    termsAndConditions: s?.termsAndConditions ?? null,
    msmeUdyamNo: s?.msmeUdyamNo ?? null,
    lutNo: s?.lutNo ?? null,
    printBankAccountId: s?.printBankAccountId ?? null,
    logoFile: s?.logoFile ?? null,
    signatureFile: s?.signatureFile ?? null,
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
