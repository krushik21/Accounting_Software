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
        billAdvances: { include: { advance: true } },
        items: { include: { item: true, uom: true } },
      },
    });
    if (!inv || inv.status === 'DRAFT') return undefined;
    // Cancelled with no number from accounting: a send may still have got through with its reply
    // lost, so accounting is asked to look. Nothing was sent if something it needs never got there.
    const unnamed = inv.status === 'CANCELLED' && !inv.erpName;
    const needed = [
      inv.supplier.erpName,
      ...inv.billAdvances.map((a) => a.advance.erpName),
      ...inv.items.flatMap((l) => [l.item.erpName, l.uom.erpName]),
    ];
    if (unnamed && needed.some((name) => !name)) return undefined;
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
      ...(inv.billAdvances.length
        ? {
            advances: inv.billAdvances.map((a) => ({
              paymentErpName: a.advance.erpName!,
              amount: Number(a.amount),
            })),
          }
        : {}),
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
    if (!res.erpName) return res; // accounting never had it
    await this.prisma.purchaseInvoice.update({
      where: { id: inv.id },
      data: {
        erpName: res.erpName,
        ...(res.tdsAmount !== undefined ? { tdsAmount: res.tdsAmount } : {}),
        ...(res.totalAmount !== undefined ? { totalAmount: res.totalAmount } : {}),
      },
    });
    // With an advance on the bill, TDS falls when it is submitted: what is still due changes with it.
    if (inv.status === 'SUBMITTED' && inv.billAdvances.length && res.tdsAmount !== undefined) {
      const now = await this.prisma.purchaseInvoice.findUniqueOrThrow({
        where: { id: inv.id },
        include: { debitNotes: { where: { status: 'SUBMITTED' } } },
      });
      const noted = now.debitNotes.reduce((t, n) => t + Number(n.totalAmount), 0);
      const due = Number(now.totalAmount) - res.tdsAmount - Number(now.paidAmount) - noted;
      await this.prisma.purchaseInvoice.update({
        where: { id: inv.id },
        data: { outstandingAmount: Math.max(0, Math.round(due * 100) / 100) },
      });
    }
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
    // Cancelled with no number from accounting: a send may still have got through with its reply
    // lost, so accounting is asked to look. Nothing was sent if something it needs never got there.
    const unnamed = dn.status === 'CANCELLED' && !dn.erpName;
    const needed = [
      dn.supplier.erpName,
      dn.purchaseInvoice.erpName,
      ...dn.items.flatMap((l) => [l.item.erpName, l.uom.erpName]),
    ];
    if (unnamed && needed.some((name) => !name)) return undefined;
    if (!dn.supplier.erpName) throw waiting(`supplier "${dn.supplier.name}"`);
    if (!dn.purchaseInvoice.erpName) throw waiting(`purchase invoice "${dn.purchaseInvoice.code}"`);
    if (!unnamed && dn.purchaseInvoice.syncStatus !== 'SUCCESS')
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
        ...(dn.rateOnly ? { rateOnly: true } : {}),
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
    if (!res.erpName) return res; // accounting never had it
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
        allocations: {
          include: {
            purchaseInvoice: { include: { debitNotes: { where: { rateOnly: true, status: 'SUBMITTED' } } } },
          },
        },
        advanceUses: { include: { advance: true, purchaseInvoice: true } },
      },
    });
    if (!pay || pay.status === 'DRAFT') return undefined;
    // Cancelled with no number from accounting: a send may still have got through with its reply
    // lost, so accounting is asked to look. Nothing was sent if something it needs never got there.
    const unnamed = pay.status === 'CANCELLED' && !pay.erpName;
    const needed = [
      pay.supplier.erpName,
      ...pay.allocations.map((a) => a.purchaseInvoice.erpName),
      ...pay.advanceUses.flatMap((u) => [u.advance.erpName, u.purchaseInvoice.erpName]),
    ];
    if (unnamed && needed.some((name) => !name)) return undefined;
    if (!pay.supplier.erpName) throw waiting(`supplier "${pay.supplier.name}"`);
    if (pay.bankAccount && !pay.bankAccount.erpLedger)
      throw waiting(`bank account "${pay.bankAccount.accountName}"`);
    for (const u of pay.advanceUses) {
      if (!u.advance.erpName || !u.purchaseInvoice.erpName) throw waiting(`advance ${u.advance.code}`);
      if (!unnamed && u.purchaseInvoice.syncStatus !== 'SUCCESS') throw waitingToFinish(`invoice ${u.purchaseInvoice.code}`);
    }
    for (const a of pay.allocations) {
      if (Number(a.allocatedAmount) < 0 && pay.status === 'SUBMITTED') {
        const unsent = await this.prisma.debitNote.findFirst({
          where: { purchaseInvoiceId: a.purchaseInvoiceId, status: 'SUBMITTED', syncStatus: { not: 'SUCCESS' } },
        });
        if (unsent) throw waitingToFinish(`note ${unsent.code}`);
      }
      if (!a.purchaseInvoice.erpName) throw waiting(`purchase invoice "${a.purchaseInvoice.code}"`);
      if (!unnamed && a.purchaseInvoice.syncStatus !== 'SUCCESS')
        throw waitingToFinish(`bill ${a.purchaseInvoice.code}`);
    }

    const tds = pay.tdsCategoryId
      ? await this.prisma.masterListEntry.findFirst({ where: { id: pay.tdsCategoryId } })
      : null;
    if (tds && !tds.erpName) throw waiting(`TDS section "${tds.name}"`);

    const res = await engine.request<{ erpName: string; tdsAmount?: number }>(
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
        isOpening: pay.isOpening,
        ...(tds ? { tdsCategory: tds.erpName } : {}),
        advances: pay.advanceUses.map((u) => ({
          advanceErpName: u.advance.erpName!,
          advanceType: u.advance.isOpening ? 'Journal Entry' : 'Payment Entry',
          invoiceErpName: u.purchaseInvoice.erpName!,
          amount: Number(u.amount),
        })),
        allocations: pay.allocations.map((a) => ({
          invoiceErpName: a.purchaseInvoice.erpName!,
          allocatedAmount: Number(a.allocatedAmount),
          ...(Number(a.allocatedAmount) < 0 && a.purchaseInvoice.debitNotes.length
            ? { noteErpNames: a.purchaseInvoice.debitNotes.flatMap((n) => (n.erpName ? [n.erpName] : [])) }
            : {}),
          kasarAmount: Number(a.kasarAmount),
          discountAmount: Number(a.discountAmount),
        })),
      },
    );
    if (!res.erpName) return res; // accounting never had it
    await this.prisma.supplierPayment.update({
      where: { id: pay.id },
      data: {
        erpName: res.erpName,
        ...(res.tdsAmount === undefined ? {} : { tdsAmount: res.tdsAmount }),
      },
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
