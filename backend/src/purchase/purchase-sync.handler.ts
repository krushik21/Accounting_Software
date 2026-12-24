import { HttpStatus, Injectable, OnModuleInit } from '@nestjs/common';
import type { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import type { Prisma, SyncJob } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SyncRegistry } from '../sync/sync.registry.js';
import type { SyncHandler, SyncStatusChange } from '../sync/sync.types.js';

export const PURCHASE_INVOICE_ENTITY = 'PURCHASE_INVOICE';
export const DEBIT_NOTE_ENTITY = 'DEBIT_NOTE';
export const SUPPLIER_PAYMENT_ENTITY = 'SUPPLIER_PAYMENT';
export const PURCHASE_UPSERT = 'UPSERT';

type Tx = Prisma.TransactionClient;

function ctxOf(job: SyncJob) {
  return {
    correlationId: job.correlationId ?? job.id,
    tenantId: job.tenantId,
    actingUserId: job.createdById ?? undefined,
    idempotencyKey: job.idempotencyKey,
  };
}

/** The document it depends on exists in accounting but has not finished sending (e.g. not submitted there yet). */
function waitingToFinish(what: string): AppError {
  return new AppError(
    ErrorCode.ACCOUNTING_ENGINE_ERROR,
    `Waiting for ${what} to finish sending`,
    HttpStatus.SERVICE_UNAVAILABLE,
    true,
  );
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
export class PurchaseInvoiceSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = PURCHASE_INVOICE_ENTITY;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: SyncRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    const inv = await this.prisma.purchaseInvoice.findUnique({
      where: { id: job.entityId },
      include: {
        supplier: true,
        paymentTerms: true,
        tdsCategory: true,
        items: { include: { item: true, uom: true } },
      },
    });
    if (!inv || inv.status === 'DRAFT') return undefined;
    // Cancelled before it ever reached accounting: nothing to cancel there.
    if (inv.status === 'CANCELLED' && !inv.erpName) return undefined;
    if (!inv.supplier.erpName) throw waiting(`supplier "${inv.supplier.name}"`);
    if (inv.paymentTerms && !inv.paymentTerms.erpName)
      throw waiting(`payment terms "${inv.paymentTerms.name}"`);
    if (inv.applyTds && inv.tdsCategory && !inv.tdsCategory.erpName)
      throw waiting(`TDS section "${inv.tdsCategory.name}"`);
    for (const line of inv.items) {
      if (!line.item.erpName) throw waiting(`item "${line.item.itemCode}"`);
      if (!line.uom.erpName) throw waiting(`unit "${line.uom.name}"`);
    }

    const res = await engine.request<{
      erpName: string;
      subtotal?: number;
      cgstAmount?: number;
      sgstAmount?: number;
      igstAmount?: number;
      tdsAmount?: number;
      totalAmount?: number;
    }>('PUT', `/purchase-invoices/${inv.id}`, ctxOf(job), {
      erpName: inv.erpName,
      code: inv.code,
      supplierErpName: inv.supplier.erpName,
      billNo: inv.billNo,
      billDate: inv.billDate.toISOString().slice(0, 10),
      postingDate: inv.postingDate.toISOString().slice(0, 10),
      paymentTerms: inv.paymentTerms?.erpName ?? null,
      applyTds: inv.applyTds,
      tdsCategory: inv.tdsCategory?.erpName ?? null,
      isReverseCharge: inv.isReverseCharge,
      placeOfSupply: inv.placeOfSupply,
      cgstAmount: Number(inv.cgstAmount),
      sgstAmount: Number(inv.sgstAmount),
      igstAmount: Number(inv.igstAmount),
      status: inv.status,
      // An unpaid bill from the old books: one amount against the opening account, no items or tax.
      ...(inv.isOpening
        ? {
            opening: {
              amount: Number(inv.totalAmount),
              dueDate: (inv.dueDate ?? inv.postingDate).toISOString().slice(0, 10),
              
            },
          }
        : {}),
      items: inv.items.map((l) => ({
        itemCode: l.item.erpName!,
        uom: l.uom.erpName!,
        qty: Number(l.qty),
        rate: Number(l.rate),
        itcEligible: l.itcEligible,
      })),
    });
    await this.prisma.purchaseInvoice.update({
      where: { id: inv.id },
      data: {
        erpName: res.erpName,
        ...(res.tdsAmount !== undefined ? { tdsAmount: res.tdsAmount } : {}),
        ...(res.totalAmount !== undefined ? { totalAmount: res.totalAmount } : {}),
      },
    });
    return res;
  }

  async applyStatus(tx: Tx, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpName?: string } | undefined;
    await tx.purchaseInvoice.updateMany({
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
export class DebitNoteSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = DEBIT_NOTE_ENTITY;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: SyncRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    const dn = await this.prisma.debitNote.findUnique({
      where: { id: job.entityId },
      include: {
        supplier: true,
        purchaseInvoice: true,
        items: { include: { item: true, uom: true } },
      },
    });
    if (!dn || dn.status === 'DRAFT') return undefined;
    // Cancelled before it ever reached accounting: nothing to cancel there.
    if (dn.status === 'CANCELLED' && !dn.erpName) return undefined;
    if (!dn.supplier.erpName) throw waiting(`supplier "${dn.supplier.name}"`);
    if (!dn.purchaseInvoice.erpName) throw waiting(`purchase invoice "${dn.purchaseInvoice.code}"`);
    if (dn.purchaseInvoice.syncStatus !== 'SUCCESS')
      throw waitingToFinish(`bill ${dn.purchaseInvoice.code}`);
    for (const line of dn.items) {
      if (!line.item.erpName) throw waiting(`item "${line.item.itemCode}"`);
      if (!line.uom.erpName) throw waiting(`unit "${line.uom.name}"`);
    }

    const res = await engine.request<{ erpName: string }>(
      'PUT',
      `/debit-notes/${dn.id}`,
      ctxOf(job),
      {
        erpName: dn.erpName,
        code: dn.code,
        returnAgainstErpName: dn.purchaseInvoice.erpName,
        supplierErpName: dn.supplier.erpName,
        postingDate: dn.postingDate.toISOString().slice(0, 10),
        reason: dn.reason,
        isReverseCharge: dn.isReverseCharge,
        placeOfSupply: dn.placeOfSupply,
        cgstAmount: Number(dn.cgstAmount),
        sgstAmount: Number(dn.sgstAmount),
        igstAmount: Number(dn.igstAmount),
        status: dn.status,
        items: dn.items.map((l) => ({
          itemCode: l.item.erpName!,
          uom: l.uom.erpName!,
          qty: Number(l.qty),
          rate: Number(l.rate),
        })),
      },
    );
    await this.prisma.debitNote.update({
      where: { id: dn.id },
      data: { erpName: res.erpName },
    });
    return res;
  }

  async applyStatus(tx: Tx, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpName?: string } | undefined;
    await tx.debitNote.updateMany({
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
export class SupplierPaymentSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = SUPPLIER_PAYMENT_ENTITY;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: SyncRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    const pay = await this.prisma.supplierPayment.findUnique({
      where: { id: job.entityId },
      include: {
        supplier: true,
        bankAccount: true,
        allocations: { include: { purchaseInvoice: true } },
      },
    });
    if (!pay || pay.status === 'DRAFT') return undefined;
    // Cancelled before it ever reached accounting: nothing to cancel there.
    if (pay.status === 'CANCELLED' && !pay.erpName) return undefined;
    if (!pay.supplier.erpName) throw waiting(`supplier "${pay.supplier.name}"`);
    if (pay.bankAccount && !pay.bankAccount.erpLedger)
      throw waiting(`bank account "${pay.bankAccount.accountName}"`);
    for (const a of pay.allocations) {
      if (Number(a.allocatedAmount) < 0 && pay.status === 'SUBMITTED') {
        const unsent = await this.prisma.debitNote.findFirst({
          where: { purchaseInvoiceId: a.purchaseInvoiceId, status: 'SUBMITTED', syncStatus: { not: 'SUCCESS' } },
        });
        if (unsent) throw waitingToFinish(`note ${unsent.code}`);
      }
      if (!a.purchaseInvoice.erpName) throw waiting(`purchase invoice "${a.purchaseInvoice.code}"`);
      if (a.purchaseInvoice.syncStatus !== 'SUCCESS')
        throw waitingToFinish(`bill ${a.purchaseInvoice.code}`);
    }

    const res = await engine.request<{ erpName: string }>(
      'PUT',
      `/supplier-payments/${pay.id}`,
      ctxOf(job),
      {
        erpName: pay.erpName,
        code: pay.code,
        supplierErpName: pay.supplier.erpName,
        postingDate: pay.postingDate.toISOString().slice(0, 10),
        modeOfPayment: pay.modeOfPayment,
        bankLedger: pay.bankAccount?.erpLedger ?? null,
        amount: Number(pay.amount),
        referenceNo: pay.referenceNo,
        referenceDate: pay.referenceDate ? pay.referenceDate.toISOString().slice(0, 10) : null,
        status: pay.status,
        allocations: pay.allocations.map((a) => ({
          invoiceErpName: a.purchaseInvoice.erpName!,
          allocatedAmount: Number(a.allocatedAmount),
        })),
      },
    );
    await this.prisma.supplierPayment.update({
      where: { id: pay.id },
      data: { erpName: res.erpName },
    });
    return res;
  }

  async applyStatus(tx: Tx, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpName?: string } | undefined;
    await tx.supplierPayment.updateMany({
      where: { id: change.entityId },
      data: {
        syncStatus: change.status,
        syncError: change.error,
        ...(r?.erpName ? { erpName: r.erpName } : {}),
      },
    });
  }
}
