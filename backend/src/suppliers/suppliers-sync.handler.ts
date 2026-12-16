import { HttpStatus, Injectable, OnModuleInit } from '@nestjs/common';
import type { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { GST_CATEGORY_ERP, type GstCategory } from '../common/party/party-rules.js';
import type { Prisma, SyncJob } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SyncRegistry } from '../sync/sync.registry.js';
import type { SyncHandler, SyncStatusChange } from '../sync/sync.types.js';

export const SUPPLIER_ENTITY = 'SUPPLIER';
export const SUPPLIER_BANK_ENTITY = 'SUPPLIER_BANK_ACCOUNT';
export const TDS_CATEGORY_ENTITY = 'TDS_CATEGORY';
export const SUPPLIER_UPSERT = 'UPSERT';

type Tx = Prisma.TransactionClient;

const SUPPLIER_TYPE_ERP: Record<string, string> = {
  COMPANY: 'Company',
  INDIVIDUAL: 'Individual',
  PARTNERSHIP: 'Partnership',
  PROPRIETORSHIP: 'Proprietorship',
};

function ctxOf(job: SyncJob) {
  return {
    correlationId: job.correlationId ?? job.id,
    tenantId: job.tenantId,
    actingUserId: job.createdById ?? undefined,
    idempotencyKey: job.idempotencyKey,
  };
}

function waiting(what: string): AppError {
  return new AppError(
    ErrorCode.ACCOUNTING_ENGINE_ERROR,
    `Waiting for ${what} to reach accounting`,
    HttpStatus.SERVICE_UNAVAILABLE,
    true,
  );
}

@Injectable()
export class TdsCategorySyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = TDS_CATEGORY_ENTITY;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: SyncRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    const entry = await this.prisma.masterListEntry.findUnique({ where: { id: job.entityId } });
    if (!entry) return undefined;
    const settings = await this.prisma.companySettings.findUnique({
      where: { companyId: entry.companyId },
    });
    if (!settings?.tdsPayableLedger) {
      throw new AppError(
        ErrorCode.VALIDATION_FAILED,
        'TDS payable ledger is not set: configure it via PUT /api/tds-sections/ledger first',
        HttpStatus.BAD_REQUEST,
        false,
      );
    }
    return engine.request(
      'PUT',
      `/tds-sections/${encodeURIComponent(entry.erpName ?? entry.name)}/account`,
      ctxOf(job),
      { account: settings.tdsPayableLedger },
    );
  }

  async applyStatus(tx: Tx, change: SyncStatusChange): Promise<void> {
    await tx.masterListEntry.updateMany({
      where: { id: change.entityId },
      data: { syncStatus: change.status, syncError: change.error },
    });
  }
}

@Injectable()
export class SupplierSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = SUPPLIER_ENTITY;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: SyncRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    const s = await this.prisma.supplier.findUnique({
      where: { id: job.entityId },
      include: {
        supplierGroup: true,
        paymentTerms: true,
        tdsCategory: true,
        addresses: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
        contacts: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
      },
    });
    if (!s) return undefined;
    if (!s.supplierGroup.erpName) throw waiting(`supplier group "${s.supplierGroup.name}"`);
    if (s.paymentTerms && !s.paymentTerms.erpName)
      throw waiting(`payment terms "${s.paymentTerms.name}"`);
    if (s.tdsCategory && !s.tdsCategory.erpName)
      throw waiting(`TDS section "${s.tdsCategory.name}"`);

    const res = await engine.request<{
      erpName: string;
      addresses: { ref: string; erpName: string }[];
      contacts: { ref: string; erpName: string }[];
    }>('PUT', `/suppliers/${s.id}`, ctxOf(job), {
      erpName: s.erpName,
      name: s.name,
      supplierType: SUPPLIER_TYPE_ERP[s.supplierType],
      supplierGroup: s.supplierGroup.erpName,
      gstCategory: GST_CATEGORY_ERP[s.gstCategory as GstCategory],
      gstin: s.gstin,
      pan: s.pan,
      paymentTerms: s.paymentTerms?.erpName ?? null,
      tdsCategory: s.tdsCategory?.erpName ?? null,
      isActive: s.isActive,
      addresses: s.addresses.map((a) => ({
        ref: a.id,
        erpName: a.erpName,
        addressType: a.addressType,
        title: a.title,
        line1: a.line1,
        line2: a.line2,
        city: a.city,
        stateCode: a.stateCode,
        pincode: a.pincode,
        country: a.country,
        gstin: a.gstin,
        isPrimary: a.isPrimary,
        isActive: a.isActive,
      })),
      contacts: s.contacts.map((c) => ({
        ref: c.id,
        erpName: c.erpName,
        firstName: c.firstName,
        lastName: c.lastName,
        email: c.email,
        mobile: c.mobile,
        phone: c.phone,
        isPrimary: c.isPrimary,
        isActive: c.isActive,
      })),
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.supplier.update({ where: { id: s.id }, data: { erpName: res.erpName } });
      for (const a of res.addresses) {
        await tx.supplierAddress.update({ where: { id: a.ref }, data: { erpName: a.erpName } });
      }
      for (const c of res.contacts) {
        await tx.supplierContact.update({ where: { id: c.ref }, data: { erpName: c.erpName } });
      }
    });
    return res;
  }

  async applyStatus(tx: Tx, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpName?: string } | undefined;
    await tx.supplier.updateMany({
      where: { id: change.entityId },
      data: {
        syncStatus: change.status,
        syncError: change.error,
        ...(r?.erpName ? { erpName: r.erpName } : {}),
      },
    });
  }
}

@Injectable()
export class SupplierBankSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = SUPPLIER_BANK_ENTITY;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: SyncRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    const b = await this.prisma.supplierBankAccount.findUnique({
      where: { id: job.entityId },
      include: { supplier: true },
    });
    if (!b) return undefined;
    if (!b.supplier.erpName) throw waiting(`supplier "${b.supplier.name}"`);

    const res = await engine.request<{ erpBankAccount: string }>(
      'PUT',
      `/suppliers/${b.supplierId}/bank-accounts/${b.id}`,
      ctxOf(job),
      {
        supplierErpName: b.supplier.erpName,
        erpBankAccount: b.erpBankAccount,
        bankName: b.bankName,
        accountHolderName: b.accountHolderName,
        accountNumber: b.accountNumber,
        ifsc: b.ifsc,
        branch: b.branch,
        isDefault: b.isDefault,
        isActive: b.isActive,
      },
    );
    await this.prisma.supplierBankAccount.update({
      where: { id: b.id },
      data: { erpBankAccount: res.erpBankAccount },
    });
    return res;
  }

  async applyStatus(tx: Tx, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpBankAccount?: string } | undefined;
    await tx.supplierBankAccount.updateMany({
      where: { id: change.entityId },
      data: {
        syncStatus: change.status,
        syncError: change.error,
        ...(r?.erpBankAccount ? { erpBankAccount: r.erpBankAccount } : {}),
      },
    });
  }
}
