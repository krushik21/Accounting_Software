import { HttpStatus, Injectable, OnModuleInit } from '@nestjs/common';
import type { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { GST_CATEGORY_ERP, type GstCategory } from '../common/party/party-rules.js';
import type { Prisma, SyncJob } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SyncRegistry } from '../sync/sync.registry.js';
import type { SyncHandler, SyncStatusChange } from '../sync/sync.types.js';

export const CUSTOMER_ENTITY = 'CUSTOMER';
export const CUSTOMER_BANK_ENTITY = 'CUSTOMER_BANK_ACCOUNT';
export const CUSTOMER_UPSERT = 'UPSERT';

type Tx = Prisma.TransactionClient;

const CUSTOMER_TYPE_ERP: Record<string, string> = {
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
export class CustomerSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = CUSTOMER_ENTITY;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: SyncRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    const c = await this.prisma.customer.findUnique({
      where: { id: job.entityId },
      include: {
        customerGroup: true,
        territory: true,
        paymentTerms: true,
        addresses: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
        contacts: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
      },
    });
    if (!c) return undefined;
    if (!c.customerGroup.erpName) throw waiting(`customer group "${c.customerGroup.name}"`);
    if (!c.territory.erpName) throw waiting(`territory "${c.territory.name}"`);
    if (c.paymentTerms && !c.paymentTerms.erpName)
      throw waiting(`payment terms "${c.paymentTerms.name}"`);

    const res = await engine.request<{
      erpName: string;
      addresses: { ref: string; erpName: string }[];
      contacts: { ref: string; erpName: string }[];
    }>('PUT', `/customers/${c.id}`, ctxOf(job), {
      erpName: c.erpName,
      name: c.name,
      customerType: CUSTOMER_TYPE_ERP[c.customerType],
      customerGroup: c.customerGroup.erpName,
      territory: c.territory.erpName,
      gstCategory: GST_CATEGORY_ERP[c.gstCategory as GstCategory],
      gstin: c.gstin,
      pan: c.pan,
      paymentTerms: c.paymentTerms?.erpName ?? null,
      creditLimit: c.creditLimit !== null ? Number(c.creditLimit) : null,
      isActive: c.isActive,
      addresses: c.addresses.map((a) => ({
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
      contacts: c.contacts.map((ct) => ({
        ref: ct.id,
        erpName: ct.erpName,
        firstName: ct.firstName,
        lastName: ct.lastName,
        email: ct.email,
        mobile: ct.mobile,
        phone: ct.phone,
        isPrimary: ct.isPrimary,
        isActive: ct.isActive,
      })),
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.customer.update({ where: { id: c.id }, data: { erpName: res.erpName } });
      for (const a of res.addresses) {
        await tx.customerAddress.update({ where: { id: a.ref }, data: { erpName: a.erpName } });
      }
      for (const ct of res.contacts) {
        await tx.customerContact.update({ where: { id: ct.ref }, data: { erpName: ct.erpName } });
      }
    });
    return res;
  }

  async applyStatus(tx: Tx, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpName?: string } | undefined;
    await tx.customer.updateMany({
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
export class CustomerBankSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = CUSTOMER_BANK_ENTITY;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: SyncRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    const b = await this.prisma.customerBankAccount.findUnique({
      where: { id: job.entityId },
      include: { customer: true },
    });
    if (!b) return undefined;
    if (!b.customer.erpName) throw waiting(`customer "${b.customer.name}"`);

    const res = await engine.request<{ erpBankAccount: string }>(
      'PUT',
      `/customers/${b.customerId}/bank-accounts/${b.id}`,
      ctxOf(job),
      {
        customerErpName: b.customer.erpName,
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
    await this.prisma.customerBankAccount.update({
      where: { id: b.id },
      data: { erpBankAccount: res.erpBankAccount },
    });
    return res;
  }

  async applyStatus(tx: Tx, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpBankAccount?: string } | undefined;
    await tx.customerBankAccount.updateMany({
      where: { id: change.entityId },
      data: {
        syncStatus: change.status,
        syncError: change.error,
        ...(r?.erpBankAccount ? { erpBankAccount: r.erpBankAccount } : {}),
      },
    });
  }
}
