import { decideSalesGst, type GstCategoryName } from '../common/tax/tax-rules.js';
import { HttpStatus, Injectable, OnModuleInit } from '@nestjs/common';
import type { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import type { Prisma, SyncJob } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SyncRegistry } from '../sync/sync.registry.js';
import type { SyncHandler, SyncStatusChange } from '../sync/sync.types.js';

export const SALES_INVOICE_ENTITY = 'SALES_INVOICE';
export const CREDIT_NOTE_ENTITY = 'CREDIT_NOTE';
export const CUSTOMER_PAYMENT_ENTITY = 'CUSTOMER_PAYMENT';
export const SALES_UPSERT = 'UPSERT';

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

/** GST inside a service advance, split the same way as on an invoice to this customer. */
function advanceGst(pay: {
  advanceGstRate: unknown;
  company: { stateCode: string };
  customer: {
    gstCategory: GstCategoryName;
    addresses: { addressType: string; stateCode: string }[];
  };
}) {
  const rate = Number(pay.advanceGstRate ?? 0);
  if (!rate) return undefined;
  const { addresses } = pay.customer;
  const shipTo =
    addresses.find((a) => a.addressType === 'SHIPPING') ??
    addresses.find((a) => a.addressType === 'BILLING');
  const gst = decideSalesGst({
    customerCategory: pay.customer.gstCategory,
    shipToStateCode: shipTo?.stateCode ?? pay.company.stateCode,
    companyStateCode: pay.company.stateCode,
    hasLut: false,
  });
  return { rate, interState: gst.mode === 'IGST', placeOfSupply: gst.placeOfSupply };
}

@Injectable()
export class SalesInvoiceSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = SALES_INVOICE_ENTITY;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: SyncRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    const inv = await this.prisma.salesInvoice.findUnique({
      where: { id: job.entityId },
      include: {
        customer: true,
        paymentTerms: true,
        items: { include: { item: true, uom: true } },
      },
    });
    if (!inv || inv.status === 'DRAFT') return undefined;
    // Cancelled with no number from accounting: a send may still have got through with its reply
    // lost, so accounting is asked to look. Nothing was sent if something it needs never got there.
    const unnamed = inv.status === 'CANCELLED' && !inv.erpName;
    const needed = [
      inv.customer.erpName,
      ...inv.items.flatMap((l) => [l.item.erpName, l.uom.erpName]),
    ];
    if (unnamed && needed.some((name) => !name)) return undefined;
    if (!inv.customer.erpName) throw waiting(`customer "${inv.customer.name}"`);
    if (inv.paymentTerms && !inv.paymentTerms.erpName)
      throw waiting(`payment terms "${inv.paymentTerms.name}"`);
    for (const line of inv.items) {
      if (!line.item.erpName) throw waiting(`item "${line.item.itemCode}"`);
      if (!line.uom.erpName) throw waiting(`unit "${line.uom.name}"`);
    }

    const res = await engine.request<{
      erpName: string;
      totalAmount?: number;
    }>('PUT', `/sales-invoices/${inv.id}`, ctxOf(job), {
      erpName: inv.erpName,
      code: inv.code,
      series: inv.series,
      customerErpName: inv.customer.erpName,
      postingDate: inv.postingDate.toISOString().slice(0, 10),
      paymentTerms: inv.paymentTerms?.erpName ?? null,
      placeOfSupply: inv.placeOfSupply,
      isExport: inv.isExport,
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
              reference: inv.oldBillNo ?? undefined,
            },
          }
        : {}),
      items: inv.items.map((l) => ({
        itemCode: l.item.erpName!,
        uom: l.uom.erpName!,
        qty: Number(l.qty),
        rate: Number(l.rate),
      })),
    });
    if (!res.erpName) return res; // accounting never had it
    await this.prisma.salesInvoice.update({
      where: { id: inv.id },
      data: {
        erpName: res.erpName,
        // accounting's number is the invoice number (a bill from the old books keeps ours)
        ...(inv.isOpening ? {} : { code: res.erpName }),
        ...(res.totalAmount !== undefined ? { totalAmount: res.totalAmount } : {}),
      },
    });
    return res;
  }

  async applyStatus(tx: Tx, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpName?: string } | undefined;
    await tx.salesInvoice.updateMany({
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
export class CreditNoteSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = CREDIT_NOTE_ENTITY;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: SyncRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    const cn = await this.prisma.creditNote.findUnique({
      where: { id: job.entityId },
      include: {
        customer: true,
        salesInvoice: true,
        items: { include: { item: true, uom: true } },
      },
    });
    if (!cn || cn.status === 'DRAFT') return undefined;
    // Cancelled with no number from accounting: a send may still have got through with its reply
    // lost, so accounting is asked to look. Nothing was sent if something it needs never got there.
    const unnamed = cn.status === 'CANCELLED' && !cn.erpName;
    const needed = [
      cn.customer.erpName,
      cn.salesInvoice.erpName,
      ...cn.items.flatMap((l) => [l.item.erpName, l.uom.erpName]),
    ];
    if (unnamed && needed.some((name) => !name)) return undefined;
    if (!cn.customer.erpName) throw waiting(`customer "${cn.customer.name}"`);
    if (!cn.salesInvoice.erpName) throw waiting(`sales invoice "${cn.salesInvoice.code}"`);
    if (!unnamed && cn.salesInvoice.syncStatus !== 'SUCCESS')
      throw waitingToFinish(`invoice ${cn.salesInvoice.code}`);
    for (const line of cn.items) {
      if (!line.item.erpName) throw waiting(`item "${line.item.itemCode}"`);
      if (!line.uom.erpName) throw waiting(`unit "${line.uom.name}"`);
    }

    const res = await engine.request<{ erpName: string }>(
      'PUT',
      `/credit-notes/${cn.id}`,
      ctxOf(job),
      {
        erpName: cn.erpName,
        code: cn.code,
        returnAgainstErpName: cn.salesInvoice.erpName,
        ...(cn.rateOnly ? { rateOnly: true } : {}),
        customerErpName: cn.customer.erpName,
        postingDate: cn.postingDate.toISOString().slice(0, 10),
        reason: cn.reason,
        placeOfSupply: cn.placeOfSupply,
        isExport: cn.isExport,
        cgstAmount: Number(cn.cgstAmount),
        sgstAmount: Number(cn.sgstAmount),
        igstAmount: Number(cn.igstAmount),
        status: cn.status,
        items: cn.items.map((l) => ({
          itemCode: l.item.erpName!,
          uom: l.uom.erpName!,
          qty: Number(l.qty),
          rate: Number(l.rate),
        })),
      },
    );
    if (!res.erpName) return res; // accounting never had it
    await this.prisma.creditNote.update({
      where: { id: cn.id },
      data: { erpName: res.erpName, code: res.erpName },
    });
    return res;
  }

  async applyStatus(tx: Tx, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpName?: string } | undefined;
    await tx.creditNote.updateMany({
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
export class CustomerPaymentSyncHandler implements SyncHandler, OnModuleInit {
  readonly entityType = CUSTOMER_PAYMENT_ENTITY;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: SyncRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async send(job: SyncJob, engine: AccountingEngineClient): Promise<unknown> {
    const pay = await this.prisma.customerPayment.findUnique({
      where: { id: job.entityId },
      include: {
        customer: { include: { addresses: true } },
        company: true,
        bankAccount: true,
        allocations: {
          include: {
            salesInvoice: { include: { creditNotes: { where: { rateOnly: true, status: 'SUBMITTED' } } } },
          },
        },
        advanceUses: { include: { advance: true, salesInvoice: true } },
      },
    });
    if (!pay || pay.status === 'DRAFT') return undefined;
    // Cancelled with no number from accounting: a send may still have got through with its reply
    // lost, so accounting is asked to look. Nothing was sent if something it needs never got there.
    const unnamed = pay.status === 'CANCELLED' && !pay.erpName;
    const needed = [
      pay.customer.erpName,
      ...pay.allocations.map((a) => a.salesInvoice.erpName),
      ...pay.advanceUses.flatMap((u) => [u.advance.erpName, u.salesInvoice.erpName]),
    ];
    if (unnamed && needed.some((name) => !name)) return undefined;
    if (!pay.customer.erpName) throw waiting(`customer "${pay.customer.name}"`);
    if (pay.bankAccount && !pay.bankAccount.erpLedger)
      throw waiting(`bank account "${pay.bankAccount.accountName}"`);
    for (const u of pay.advanceUses) {
      if (!u.advance.erpName || !u.salesInvoice.erpName) throw waiting(`advance ${u.advance.code}`);
      if (!unnamed && u.salesInvoice.syncStatus !== 'SUCCESS') throw waitingToFinish(`invoice ${u.salesInvoice.code}`);
    }
    for (const a of pay.allocations) {
      if (Number(a.allocatedAmount) < 0 && pay.status === 'SUBMITTED') {
        const unsent = await this.prisma.creditNote.findFirst({
          where: { salesInvoiceId: a.salesInvoiceId, status: 'SUBMITTED', syncStatus: { not: 'SUCCESS' } },
        });
        if (unsent) throw waitingToFinish(`note ${unsent.code}`);
      }
      if (!a.salesInvoice.erpName) throw waiting(`sales invoice "${a.salesInvoice.code}"`);
      if (!unnamed && a.salesInvoice.syncStatus !== 'SUCCESS')
        throw waitingToFinish(`invoice ${a.salesInvoice.code}`);
    }

    const res = await engine.request<{ erpName: string }>(
      'PUT',
      `/customer-payments/${pay.id}`,
      ctxOf(job),
      {
        erpName: pay.erpName,
        code: pay.code,
        customerErpName: pay.customer.erpName,
        postingDate: pay.postingDate.toISOString().slice(0, 10),
        modeOfPayment: pay.modeOfPayment,
        bankLedger: pay.bankAccount?.erpLedger ?? null,
        amount: Number(pay.amount),
        referenceNo: pay.referenceNo,
        referenceDate: pay.referenceDate ? pay.referenceDate.toISOString().slice(0, 10) : null,
        status: pay.status,
        tdsAmount: Number(pay.tdsAmount),
        isOpening: pay.isOpening,
        advanceGst: advanceGst(pay),
        advances: pay.advanceUses.map((u) => ({
          advanceErpName: u.advance.erpName!,
          advanceType: u.advance.isOpening ? 'Journal Entry' : 'Payment Entry',
          invoiceErpName: u.salesInvoice.erpName!,
          amount: Number(u.amount),
        })),
        allocations: pay.allocations.map((a) => ({
          invoiceErpName: a.salesInvoice.erpName!,
          allocatedAmount: Number(a.allocatedAmount),
          ...(Number(a.allocatedAmount) < 0 && a.salesInvoice.creditNotes.length
            ? { noteErpNames: a.salesInvoice.creditNotes.flatMap((n) => (n.erpName ? [n.erpName] : [])) }
            : {}),
          tdsAmount: Number(a.tdsAmount),
          kasarAmount: Number(a.kasarAmount),
          discountAmount: Number(a.discountAmount),
        })),
      },
    );
    if (!res.erpName) return res; // accounting never had it
    await this.prisma.customerPayment.update({
      where: { id: pay.id },
      data: { erpName: res.erpName },
    });
    return res;
  }

  async applyStatus(tx: Tx, change: SyncStatusChange): Promise<void> {
    const r = change.result as { erpName?: string } | undefined;
    await tx.customerPayment.updateMany({
      where: { id: change.entityId },
      data: {
        syncStatus: change.status,
        syncError: change.error,
        ...(r?.erpName ? { erpName: r.erpName } : {}),
      },
    });
  }
}
