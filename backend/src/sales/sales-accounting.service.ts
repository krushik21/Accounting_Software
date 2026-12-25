import { writeOff, writeOffTotals } from '../common/write-off.js';
import { requireLots } from '../common/lot-check.js';
import { applyAdvanceUses, checkAdvanceUses, undoAdvanceUses } from '../common/advance.js';
import { requireInAccounting, requireItemInAccounting } from '../common/party/party-ready.js';
import { customerTdsProblem, decideSalesGst, salesPartyTaxWarnings } from '../common/tax/tax-rules.js';
import { assertNotBefore, assertNotFuture } from '../common/date-order.js';
import type { FixPaymentDetailsDto } from '../common/dto/payment-details.dto.js';
import { pageWhere, pageWindow, type DocPage, type DocPageQuery } from '../common/doc-page.js';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import type { RequestContext } from '../auth/auth.service.js';
import { billQtyProblem } from '../common/tax/bill-quantity.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { noteQtyProblem } from '../common/tax/note-quantity.js';
import { noteValueProblem } from '../common/tax/rate-note.js';
import { directInvoiceCancelProblem } from '../common/cancel-rules.js';
import { assertBooksOpen } from '../common/books-lock.js';
import { nextDocCode } from '../common/doc-number.js';
import { Prisma, type Company } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  DRAFT_NOT_CONFIRMED,
  notInAccountingMessage,
  notInAccountingYet,
} from '../common/accounting-ready.js';
import { OutboxService } from '../sync/outbox.service.js';
import { SyncWorkerService } from '../sync/sync-worker.service.js';
import type {
  CreateCreditNoteDto,
  CreateCustomerPaymentDto,
  CreateSalesInvoiceDto,
} from './dto/sales.dto.js';
import {
  CREDIT_NOTE_ENTITY,
  CUSTOMER_PAYMENT_ENTITY,
  SALES_INVOICE_ENTITY,
  SALES_UPSERT,
} from './sales-sync.handler.js';
import { selectedCompany } from '../common/company-context.js';
import { reverseStock } from '../common/stock-reversal.js';
import { lockStock } from '../common/stock-lock.js';
import { directlyBilledQty, directStockLines, postInvoiceStock, requireInvoiceWarehouse } from '../common/invoice-stock.js';
import { firstStockShortage } from '../common/stock-check.js';

type Tx = Prisma.TransactionClient;

const SI_INCLUDE = {
  creditNotes: {
    // credit is only from a final note: submitted here and accepted by accounting
    where: { status: 'SUBMITTED' as const, syncStatus: 'SUCCESS' as const },
    select: { totalAmount: true },
  },
  customer: { select: { id: true, code: true, name: true } },
  paymentTerms: { select: { id: true, name: true, discountPercent: true, discountDays: true } },
  items: {
    include: {
      item: { select: { id: true, itemCode: true, itemName: true, itemType: true } },
      uom: { select: { id: true, name: true } },
    },
  },
};

const CN_INCLUDE = {
  customer: { select: { id: true, code: true, name: true } },
  salesInvoice: { select: { id: true, code: true, outstandingAmount: true } },
  items: {
    include: {
      item: { select: { id: true, itemCode: true, itemName: true } },
      uom: { select: { id: true, name: true } },
    },
  },
};

const REC_INCLUDE = {
  customer: { select: { id: true, code: true, name: true } },
  bankAccount: { select: { id: true, accountName: true, bankName: true } },
  advanceUses: {
    include: {
      advance: { select: { id: true, code: true } },
      salesInvoice: { select: { id: true, code: true } },
    },
  },
  allocations: { include: { salesInvoice: { select: { id: true, code: true } } } },
};

/**
 * Accounting hands a discarded draft's number out again, so the deleted row must let go of it or
 * the next invoice or note cannot be saved.
 */
function codeAfterDelete(doc: { id: string; code: string; erpName: string | null }): string {
  return doc.code === doc.erpName ? `${doc.code}#${doc.id.slice(0, 8)}` : doc.code;
}

@Injectable()
export class SalesAccountingService {
  private readonly logger = new Logger(SalesAccountingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly worker: SyncWorkerService,
    private readonly engine: AccountingEngineClient,
  ) {}

  // ---- Sales Invoices ----

  /** One page of this list (the full list above stays for pick-lists). */
  async listPageInvoices(q: DocPageQuery): Promise<DocPage<ReturnType<typeof serSi>>> {
    const { page, pageSize, skip, take } = pageWindow(q);
    const where = pageWhere<Prisma.SalesInvoiceWhereInput>(q, 'customer');
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.salesInvoice.findMany({
        where,
        include: SI_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.salesInvoice.count({ where }),
    ]);
    return { docs: rows.map(serSi), total, page, pageSize };
  }

  async listInvoices(partyId?: string) {
    const rows = await this.prisma.salesInvoice.findMany({
      where: { status: { not: 'DELETED' }, ...(partyId ? { customerId: partyId } : {}) },
      include: SI_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(serSi);
  }

  async getInvoice(id: string) {
    const row = await this.prisma.salesInvoice.findUnique({ where: { id }, include: SI_INCLUDE });
    if (!row) throw notFound('Sales invoice');
    return serSi(row);
  }

  /** The printed invoice (or credit note), made by accounting from its own copy. */
  async printPdf(
    kind: 'invoice' | 'credit note',
    actorId: string,
    id: string,
    ctx: RequestContext,
  ): Promise<{ fileName: string; pdf: Buffer }> {
    const co = await this.readyCompany();
    const doc =
      kind === 'invoice'
        ? await this.prisma.salesInvoice.findUnique({ where: { id } })
        : await this.prisma.creditNote.findUnique({ where: { id } });
    if (!doc) throw notFound(kind === 'invoice' ? 'Sales invoice' : 'Credit note');
    if (doc.status === 'DRAFT' || doc.status === 'CANCELLED' || doc.status === 'DELETED')
      throw conflict(`Only a submitted ${kind} can be printed`);
    if (!doc.erpName || doc.syncStatus !== 'SUCCESS')
      throw conflict(`${doc.code} is not in accounting yet: try again in a moment`);
    const res = await this.engine.request<{ contentBase64: string }>(
      'GET',
      // a credit note is a sales invoice in accounting
      `/sales-invoices/${id}/pdf?erpName=${encodeURIComponent(doc.erpName)}`,
      { correlationId: ctx.correlationId ?? id, tenantId: co.id, actingUserId: actorId },
    );
    return { fileName: `${doc.code}.pdf`, pdf: Buffer.from(res.contentBase64, 'base64') };
  }

  async createInvoice(actorId: string, dto: CreateSalesInvoiceDto, ctx: RequestContext) {
    const co = await this.readyCompany();
    /** Non-blocking tax notes returned with the invoice (customer TCS / TDS settings). */
    const warnings: string[] = [];
    const created = await this.prisma.$transaction(async (tx) => {
      const cust = await tx.customer.findUnique({
        where: { id: dto.customerId },
        include: { addresses: { where: { isPrimary: true, isActive: true } } },
      });
      if (!cust) throw notFound('Customer');
      if (!cust.isActive) throw conflict(`Customer "${cust.name}" is disabled`);
      requireInAccounting('Customer', cust);
      warnings.push(
        ...salesPartyTaxWarnings({
          tcsApplicable: cust.tcsApplicable,
          tcsSection: cust.tcsSection,
          tcsRate: cust.tcsRate === null ? null : Number(cust.tcsRate),
          deductsTds: cust.deductsTds,
          deductsTdsSection: cust.deductsTdsSection,
        }),
      );

      const settings = await tx.companySettings.findUnique({ where: { companyId: co.id } });
      if (
        settings?.soRequiredForSalesInvoice &&
        !dto.salesOrderId &&
        !dto.items.every((l) => l.soItemId)
      ) {
        throw invalid('salesOrderId is required by company settings');
      }
      if (dto.salesOrderId) {
        const so = await tx.salesOrder.findUnique({ where: { id: dto.salesOrderId } });
        if (!so) throw notFound('Sales order');
        if (so.customerId !== dto.customerId)
          throw invalid('Sales order belongs to a different customer');
        if (so.status === 'DRAFT' || so.status === 'CANCELLED') {
          throw conflict('Linked sales order must be submitted');
        }
      }
      if (dto.deliveryNoteId) {
        const dln = await tx.deliveryNote.findUnique({ where: { id: dto.deliveryNoteId } });
        if (!dln) throw notFound('Delivery note');
        if (dln.customerId !== dto.customerId)
          throw invalid('Delivery note belongs to a different customer');
        if (dln.status !== 'SUBMITTED') {
          throw conflict('Linked delivery note must be submitted');
        }
      }

      // lines may come from several orders (one invoice over many orders): each must be this customer's, submitted
      for (const l of dto.items) {
        if (!l.soItemId) continue;
        const soLine = await tx.salesOrderItem.findUnique({ where: { id: l.soItemId } });
        if (!soLine) throw notFound('Sales order line');
        const lineOrder = await tx.salesOrder.findUnique({ where: { id: soLine.salesOrderId } });
        if (!lineOrder || lineOrder.customerId !== dto.customerId) {
          throw invalid('Sales order belongs to a different customer');
        }
        if (lineOrder.status === 'DRAFT' || lineOrder.status === 'CANCELLED') {
          throw conflict(`Sales order ${lineOrder.code} must be submitted`);
        }
        // what was already delivered on a closed order is still billed
        if (lineOrder.status === 'CLOSED' && !l.dlnItemId)
          throw conflict(`Sales order ${lineOrder.code} is closed`);
      }

      // Place of supply of goods = where they are delivered: the primary shipping address if the
      // customer has one, otherwise the billing address.
      const shipTo =
        cust.addresses.find((a) => a.addressType === 'SHIPPING') ??
        cust.addresses.find((a) => a.addressType === 'BILLING');
      const gst = decideSalesGst({
        customerCategory: cust.gstCategory,
        shipToStateCode: shipTo?.stateCode ?? co.stateCode,
        companyStateCode: co.stateCode,
        hasLut: Boolean(settings?.lutNo),
      });
      if (gst.problem) throw invalid(gst.problem);
      const intraState = gst.mode === 'CGST_SGST';
      const postingDate = new Date(dto.postingDate);

      const lines = [];
      for (const l of dto.items) {
        const item = await tx.item.findUnique({
          where: { id: l.itemId },
          include: {
            hsnCode: {
              include: { rates: { orderBy: [{ validFrom: 'desc' }, { minNetRate: 'asc' }] } },
            },
          },
        });
        if (!item) throw notFound('Item');
        if (!item.isActive) throw conflict(`Item "${item.itemCode}" is disabled`);
        requireItemInAccounting(item);
        const uom = await tx.masterListEntry.findUnique({ where: { id: l.uomId } });
        if (!uom || uom.listType !== 'UOM') throw notFound('Unit');

        const amount = round2(l.qty * l.rate);
        // Zero-rated export under LUT: no GST is charged.
        const gstRate =
          gst.mode === 'NONE' ? 0 : resolveGstRate(item.hsnCode.rates, postingDate, l.rate);
        const taxAmt = round2((amount * gstRate) / 100);
        const cgstAmount = intraState ? round2(taxAmt / 2) : 0;
        const sgstAmount = intraState ? round2(taxAmt - cgstAmount) : 0;
        const igstAmount = intraState ? 0 : taxAmt;
        lines.push({
          soItemId: l.soItemId ?? null,
          dlnItemId: l.dlnItemId ?? null,
          itemId: l.itemId,
          uomId: l.uomId,
          qty: l.qty,
          rate: l.rate,
          amount,
          gstRate,
          cgstAmount,
          sgstAmount,
          igstAmount,
          lotNumber: l.dlnItemId ? null : (l.lotNumber ?? null),
        });
      }
      // Goods with no delivery behind them: this invoice takes them out of stock, so it needs a warehouse.
      const direct = await directStockLines(tx, lines, (x) => Boolean(x.dlnItemId));
      for (const d of direct) {
        if (!d.soItemId) continue;
        const so = await tx.salesOrderItem.findUnique({ where: { id: d.soItemId } });
        if (!so) continue;
        const drafts = await tx.deliveryNoteItem.aggregate({
          _sum: { qty: true },
          where: { soItemId: d.soItemId, deliveryNote: { status: 'DRAFT' } },
        });
        const taken = Number(so.deliveredQty) + Number(drafts._sum.qty ?? 0);
        const others = await directlyBilledQty(tx, 'sales', d.soItemId);
        if (taken + others + d.qty > Number(so.qty) + 1e-9 && taken > 0)
          throw invalid(
            `${taken} of this order line was already delivered on a delivery note. Make the invoice from that delivery note, so the goods are not counted twice`,
          );
      }
      if (direct.length) {
        await requireInvoiceWarehouse(tx, dto.warehouseId);
        await requireLots(tx, { companyId: co.id, warehouseId: dto.warehouseId as string, direction: 'out', lines: direct });
        if (!settings?.negativeStockAllowed) {
          const short = await firstStockShortage(tx, co.id, dto.warehouseId as string, direct);
          if (short) throw conflict(short);
        }
      }

      await this.reserveBilledQty(tx, lines, Number(settings?.billQtyTolerancePercent ?? 0));

      const subtotal = round2(lines.reduce((s, x) => s + x.amount, 0));
      const cgstAmount = round2(lines.reduce((s, x) => s + x.cgstAmount, 0));
      const sgstAmount = round2(lines.reduce((s, x) => s + x.sgstAmount, 0));
      const igstAmount = round2(lines.reduce((s, x) => s + x.igstAmount, 0));
      const totalAmount = round2(subtotal + cgstAmount + sgstAmount + igstAmount);

      await this.assertWithinCreditLimit(tx, cust, totalAmount);

      await assertBooksOpen(tx, co.id, dto.postingDate, 'Sales invoice');
      assertNotFuture(dto.postingDate, 'Sales invoice');
      const code = await nextDocCode(tx, co.id, 'SINV');
      return tx.salesInvoice.create({
        data: {
          companyId: co.id,
          code,
          series: dto.series ?? 'SALES',
          customerId: dto.customerId,
          salesOrderId: dto.salesOrderId ?? null,
          deliveryNoteId: dto.deliveryNoteId ?? null,
          warehouseId: direct.length ? (dto.warehouseId ?? null) : null,
          postingDate,
          paymentTermsId: dto.paymentTermsId ?? cust.paymentTermsId ?? null,
          placeOfSupply: gst.placeOfSupply,
          isExport: gst.zeroRated,
          subtotal,
          cgstAmount,
          sgstAmount,
          igstAmount,
          totalAmount,
          outstandingAmount: totalAmount,
          notes: dto.notes ?? null,
          createdById: actorId,
          items: { create: lines },
        },
        include: SI_INCLUDE,
      });
    });

    const full = await this.prisma.salesInvoice.findUniqueOrThrow({
      where: { id: created.id },
      include: {
        customer: true,
        paymentTerms: true,
        items: { include: { item: true, uom: true } },
      },
    });
    if (
      full.customer.erpName &&
      (!full.paymentTerms || full.paymentTerms.erpName) &&
      full.items.every((l) => l.item.erpName && l.uom.erpName)
    ) {
      try {
        const res = await this.engine.request<{
          erpName: string;
          subtotal: number;
          cgstAmount: number;
          sgstAmount: number;
          igstAmount: number;
          totalAmount: number;
        }>(
          'PUT',
          `/sales-invoices/${full.id}`,
          { correlationId: ctx.correlationId ?? full.id, tenantId: co.id, actingUserId: actorId },
          {
            erpName: full.erpName,
            code: full.code,
            series: full.series,
            customerErpName: full.customer.erpName,
            postingDate: full.postingDate.toISOString().slice(0, 10),
            paymentTerms: full.paymentTerms?.erpName ?? null,
            placeOfSupply: full.placeOfSupply,
            isExport: full.isExport,
            cgstAmount: Number(full.cgstAmount),
            sgstAmount: Number(full.sgstAmount),
            igstAmount: Number(full.igstAmount),
            status: 'DRAFT',
            items: full.items.map((l) => ({
              itemCode: l.item.erpName!,
              uom: l.uom.erpName!,
              qty: Number(l.qty),
              rate: Number(l.rate),
            })),
          },
        );
        const total = res.totalAmount ?? Number(full.totalAmount);
        const synced = await this.prisma.salesInvoice.update({
          where: { id: full.id },
          data: {
            erpName: res.erpName,
            // accounting's number is the invoice number: one number everywhere
            code: res.erpName,
            subtotal: res.subtotal ?? Number(full.subtotal),
            cgstAmount: res.cgstAmount ?? Number(full.cgstAmount),
            sgstAmount: res.sgstAmount ?? Number(full.sgstAmount),
            igstAmount: res.igstAmount ?? Number(full.igstAmount),
            totalAmount: total,
            outstandingAmount: total,
            syncStatus: 'SUCCESS',
            syncError: null,
          },
          include: SI_INCLUDE,
        });
        return { ...serSi(synced), warnings };
      } catch (e) {
        // No draft is kept without accounting's numbers: remove it and let the user try again.
        await this.releaseBilledQty(full.id);
        await this.prisma.salesInvoice.delete({ where: { id: full.id } });
        throw e;
      }
    }

    await this.releaseBilledQty(full.id);
    await this.prisma.salesInvoice.delete({ where: { id: full.id } });
    throw conflict(
      notInAccountingMessage(
        notInAccountingYet([
          { label: 'Customer', name: full.customer.name, erpName: full.customer.erpName },
          ...(full.paymentTerms
            ? [
                {
                  label: 'Payment terms',
                  name: full.paymentTerms.name,
                  erpName: full.paymentTerms.erpName,
                },
              ]
            : []),
          ...full.items.flatMap((l) => [
            { label: 'Item', name: l.item.itemCode, erpName: l.item.erpName },
            { label: 'Unit', name: l.uom.name, erpName: l.uom.erpName },
          ]),
        ]),
      ),
    );
  }

  /**
   * Deletes a sales invoice draft: accounting's draft is removed first (if it has one), then ours is kept
   * with the status DELETED (number and history stay, hidden from lists) and its quantity is given back.
   */
  async deleteInvoice(actorId: string, id: string, ctx: RequestContext) {
    const co = await this.readyCompany();
    const doc = await this.prisma.salesInvoice.findUnique({ where: { id } });
    if (!doc) throw notFound('Sales invoice');
    if (doc.status !== 'DRAFT')
      throw conflict('Only a draft can be deleted. Cancel a submitted invoice instead.');
    if (doc.erpName) {
      await this.engine.request(
        'POST',
        `/sales-invoices/${id}/discard`,
        { correlationId: ctx.correlationId ?? id, tenantId: co.id, actingUserId: actorId },
        { erpName: doc.erpName },
      );
    }
    await this.releaseBilledQty(id);
    await this.prisma.salesInvoice.update({
      where: { id },
      data: {
        status: 'DELETED',
        deletedAt: new Date(),
        deletedById: actorId,
        code: codeAfterDelete(doc),
      },
    });
    return { id, code: doc.code, status: 'DELETED' as const };
  }

  async submitInvoice(actorId: string, id: string, ctx: RequestContext) {
    const co = await this.readyCompany();
    const updated = await this.prisma.$transaction(async (tx) => {
      const inv = await tx.salesInvoice.findUnique({ where: { id }, include: { items: true } });
      if (!inv) throw notFound('Sales invoice');
      if (inv.status !== 'DRAFT') throw conflict('Only DRAFT sales invoices can be submitted');
      // the books may have been locked since the draft was saved
      await assertBooksOpen(tx, inv.companyId, inv.postingDate, 'Sales invoice');
      if (inv.syncStatus !== 'SUCCESS') throw conflict(DRAFT_NOT_CONFIRMED);

      // Other drafts may have been submitted since this one was saved: check the limit again.
      const cust = await tx.customer.findUniqueOrThrow({ where: { id: inv.customerId } });
      requireInAccounting('Customer', cust);
      await this.assertWithinCreditLimit(tx, cust, Number(inv.totalAmount), inv.id);

      await tx.customer.update({ where: { id: inv.customerId }, data: { isUsed: true } });
      for (const l of inv.items) {
        await tx.item.update({ where: { id: l.itemId }, data: { isUsed: true } });
      }
      await this.takeDirectGoodsOut(tx, inv);
      const res = await tx.salesInvoice.update({
        where: { id },
        data: { status: 'SUBMITTED', syncStatus: 'PENDING', syncError: null },
        include: SI_INCLUDE,
      });
      await this.enqueue(tx, co.id, SALES_INVOICE_ENTITY, id, actorId, ctx);
      return res;
    });
    this.worker.nudge();
    this.logger.log(`SI_SUBMITTED id=${updated.id} code=${updated.code}`);
    return serSi(updated);
  }

  /** Submitted customer documents made before stock moved on a direct document: goods lines with no dlnItemId and no stock entry. */
  async listInvoicesWithoutStock() {
    const rows = await this.prisma.salesInvoice.findMany({
      where: { status: 'SUBMITTED', items: { some: { dlnItemId: null } } },
      include: {
        items: { include: { item: { select: { itemCode: true, itemName: true, itemType: true } }, uom: { select: { name: true } } } },
        customer: { select: { name: true } },
      },
      orderBy: { postingDate: 'desc' },
    });
    if (!rows.length) return [];
    const done = await this.prisma.stockLedgerEntry.findMany({
      where: { voucherType: 'SALES_INVOICE', voucherId: { in: rows.map((r) => r.id) } },
      select: { voucherId: true },
    });
    const has = new Set(done.map((d) => d.voucherId));
    return rows
      .filter((r) => !has.has(r.id))
      .map((r) => ({
        id: r.id,
        code: r.code,
        postingDate: r.postingDate,
        party: r.customer.name,
        lines: r.items
          .filter((l) => !l.dlnItemId && l.item.itemType === 'GOODS')
          .map((l) => ({ itemCode: l.item.itemCode, itemName: l.item.itemName, qty: Number(l.qty), uom: l.uom.name })),
      }))
      .filter((r) => r.lines.length > 0);
  }

  /** For an older document: records its goods in stock now, in the warehouse the owner picks. */
  async takeStockForInvoice(id: string, warehouseId: string) {
    await this.prisma.$transaction(async (tx) => {
      const inv = await tx.salesInvoice.findUnique({ where: { id }, include: { items: true } });
      if (!inv) throw notFound('Sales invoice');
      if (inv.status !== 'SUBMITTED') throw conflict('Only a submitted document can be added to stock');
      const done = await tx.stockLedgerEntry.count({ where: { voucherType: 'SALES_INVOICE', voucherId: id } });
      if (done > 0) throw conflict('Its stock was already recorded');
      await requireInvoiceWarehouse(tx, warehouseId);
      const updated = await tx.salesInvoice.update({
        where: { id },
        data: { warehouseId },
        include: { items: true },
      });
      await this.takeDirectGoodsOut(tx, updated);
    });
    return this.getInvoice(id);
  }

  /** A submitted invoice takes the goods of its no-delivery lines out of stock (once). */
  private async takeDirectGoodsOut(
    tx: Tx,
    inv: Prisma.SalesInvoiceGetPayload<{ include: { items: true } }>,
  ) {
    const direct = await directStockLines(tx, inv.items, (x) => Boolean(x.dlnItemId));
    if (!direct.length) return;
    const wh = await requireInvoiceWarehouse(tx, inv.warehouseId);
    const settings = await tx.companySettings.findUnique({ where: { companyId: inv.companyId } });
    await postInvoiceStock(tx, {
      companyId: inv.companyId,
      voucherType: 'SALES_INVOICE',
      voucherId: inv.id,
      warehouseId: wh.id,
      postingDate: inv.postingDate,
      direction: -1,
      lines: direct,
      negativeStockAllowed: Boolean(settings?.negativeStockAllowed),
    });
  }

  async retryInvoiceSync(id: string) {
    await this.getInvoice(id);
    await this.retry(SALES_INVOICE_ENTITY, id);
    return this.getInvoice(id);
  }

  // ---- Credit Notes ----

  /** One page of this list (the full list above stays for pick-lists). */
  async listPageCreditNotes(q: DocPageQuery): Promise<DocPage<ReturnType<typeof serCn>>> {
    const { page, pageSize, skip, take } = pageWindow(q);
    const where = pageWhere<Prisma.CreditNoteWhereInput>(q, 'customer');
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.creditNote.findMany({
        where,
        include: CN_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.creditNote.count({ where }),
    ]);
    return { docs: rows.map(serCn), total, page, pageSize };
  }

  async listCreditNotes() {
    const rows = await this.prisma.creditNote.findMany({
      where: { status: { not: 'DELETED' } },
      include: CN_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(serCn);
  }

  async getCreditNote(id: string) {
    const row = await this.prisma.creditNote.findUnique({ where: { id }, include: CN_INCLUDE });
    if (!row) throw notFound('Credit note');
    return serCn(row);
  }

  async createCreditNote(actorId: string, dto: CreateCreditNoteDto, ctx: RequestContext) {
    const co = await this.readyCompany();
    const created = await this.prisma.$transaction(async (tx) => {
      const si = await tx.salesInvoice.findUnique({
        where: { id: dto.salesInvoiceId },
        include: { items: true },
      });
      if (!si) throw notFound('Sales invoice');
      if (si.status !== 'SUBMITTED')
        throw conflict('Sales invoice must be SUBMITTED before creating a credit note');
      assertNotBefore(
        dto.postingDate,
        si.postingDate,
        `Credit note date ${dto.postingDate} is before the invoice date ${si.postingDate.toISOString().slice(0, 10)}`,
      );

      const rateOnly = dto.rateOnly === true;
      const lines = [];
      const takenBack = new Map<string, number>();
      for (const reqLine of dto.items) {
        const siItem = si.items.find((x) => x.id === reqLine.siItemId);
        if (!siItem) throw notFound('Sales invoice line');
        // Atomic increment first, then check: earlier notes (and drafts) count, concurrent saves cannot both pass.
        // A rate difference takes no quantity back: the 0 increment only locks the line.
        const after = await tx.salesInvoiceItem.update({
          where: { id: siItem.id },
          data: { creditedQty: { increment: rateOnly ? 0 : reqLine.qty } },
        });
        const problem = noteQtyProblem({
          requested: reqLine.qty,
          invoiced: Number(siItem.qty),
          alreadyNoted: rateOnly ? 0 : Number(after.creditedQty) - reqLine.qty,
          noun: 'Credit note',
        });
        if (problem) throw invalid(problem);
        if (rateOnly && !reqLine.rate) throw invalid('Enter the difference per unit on each line');
        if (rateOnly && reqLine.goodsBackQty)
          throw invalid('A rate difference moves no goods');
        const goodsBack = reqLine.goodsBackQty ?? 0;
        if (goodsBack > 0) {
          if (goodsBack > reqLine.qty)
            throw invalid('Goods that came back cannot be more than the quantity on the note');
          if (!siItem.dlnItemId) {
            // A direct invoice (no delivery): the goods left stock with the invoice itself, so they come back the same way.
            await this.assertDirectGoodsCanComeBack(tx, si, siItem.itemId);
          } else {
            const open =
              (await this.deliveryLineOpenToReturn(tx, siItem.dlnItemId)) -
              (takenBack.get(siItem.dlnItemId) ?? 0);
            if (goodsBack > open)
              throw invalid(
                `Only ${Math.max(0, open)} of this delivery line can still come back (the rest was already returned or is on another draft)`,
              );
            takenBack.set(siItem.dlnItemId, (takenBack.get(siItem.dlnItemId) ?? 0) + goodsBack);
          }
        }
        const rate = rateOnly ? reqLine.rate! : Number(siItem.rate);
        const amount = round2(reqLine.qty * rate);
        const billed = Number(siItem.amount);
        const earlierRate = await tx.creditNoteItem.aggregate({
          _sum: { amount: true },
          where: {
            siItemId: siItem.id,
            creditNote: { rateOnly: true, status: { in: ['DRAFT', 'SUBMITTED'] } },
          },
        });
        const over = noteValueProblem({
          invoicedAmount: billed,
          rate: Number(siItem.rate),
          notedQty: Number(after.creditedQty),
          rateAmount:
            Number(earlierRate._sum.amount ?? 0) +
            lines
              .filter((l) => rateOnly && l.siItemId === siItem.id)
              .reduce((sum, l) => sum + l.amount, 0) +
            (rateOnly ? amount : 0),
        });
        if (over) throw invalid(over);
        // GST follows the money on a rate difference, and the quantity on a return
        const ratio = rateOnly
          ? billed > 0 ? amount / billed : 0
          : Number(siItem.qty) > 0 ? reqLine.qty / Number(siItem.qty) : 0;
        lines.push({
          goodsBackQty: goodsBack,
          siItemId: siItem.id,
          itemId: siItem.itemId,
          uomId: siItem.uomId,
          qty: reqLine.qty,
          rate,
          amount,
          gstRate: Number(siItem.gstRate),
          cgstAmount: round2(Number(siItem.cgstAmount) * ratio),
          sgstAmount: round2(Number(siItem.sgstAmount) * ratio),
          igstAmount: round2(Number(siItem.igstAmount) * ratio),
        });
      }
      const subtotal = round2(lines.reduce((s, x) => s + x.amount, 0));
      const cgstAmount = round2(lines.reduce((s, x) => s + x.cgstAmount, 0));
      const sgstAmount = round2(lines.reduce((s, x) => s + x.sgstAmount, 0));
      const igstAmount = round2(lines.reduce((s, x) => s + x.igstAmount, 0));
      const totalAmount = round2(subtotal + cgstAmount + sgstAmount + igstAmount);

      await assertBooksOpen(tx, co.id, dto.postingDate, 'Credit note');
      assertNotFuture(dto.postingDate, 'Credit note');
      const code = await nextDocCode(tx, co.id, 'CN');
      return tx.creditNote.create({
        data: {
          companyId: co.id,
          code,
          rateOnly,
          salesInvoiceId: si.id,
          customerId: si.customerId,
          postingDate: new Date(dto.postingDate),
          reason: dto.reason ?? null,
          placeOfSupply: si.placeOfSupply,
          isExport: si.isExport,
          subtotal,
          cgstAmount,
          sgstAmount,
          igstAmount,
          totalAmount,
          createdById: actorId,
          items: { create: lines },
        },
        include: CN_INCLUDE,
      });
    });

    const full = await this.prisma.creditNote.findUniqueOrThrow({
      where: { id: created.id },
      include: {
        customer: true,
        salesInvoice: true,
        items: { include: { item: true, uom: true } },
      },
    });
    if (
      full.customer.erpName &&
      full.salesInvoice.erpName &&
      full.items.every((l) => l.item.erpName && l.uom.erpName)
    ) {
      try {
        const res = await this.engine.request<{
          erpName: string;
          subtotal: number;
          cgstAmount: number;
          sgstAmount: number;
          igstAmount: number;
          totalAmount: number;
        }>(
          'PUT',
          `/credit-notes/${full.id}`,
          { correlationId: ctx.correlationId ?? full.id, tenantId: co.id, actingUserId: actorId },
          {
            erpName: full.erpName,
            code: full.code,
            returnAgainstErpName: full.salesInvoice.erpName,
            ...(full.rateOnly ? { rateOnly: true } : {}),
            customerErpName: full.customer.erpName,
            postingDate: full.postingDate.toISOString().slice(0, 10),
            reason: full.reason,
            placeOfSupply: full.placeOfSupply,
            isExport: full.isExport,
            cgstAmount: Number(full.cgstAmount),
            sgstAmount: Number(full.sgstAmount),
            igstAmount: Number(full.igstAmount),
            status: 'DRAFT',
            items: full.items.map((l) => ({
              itemCode: l.item.erpName!,
              uom: l.uom.erpName!,
              qty: Number(l.qty),
              rate: Number(l.rate),
            })),
          },
        );
        const synced = await this.prisma.creditNote.update({
          where: { id: full.id },
          data: {
            erpName: res.erpName,
            // the number printed on the note is accounting's
            code: res.erpName,
            subtotal: res.subtotal ?? Number(full.subtotal),
            cgstAmount: res.cgstAmount ?? Number(full.cgstAmount),
            sgstAmount: res.sgstAmount ?? Number(full.sgstAmount),
            igstAmount: res.igstAmount ?? Number(full.igstAmount),
            totalAmount: res.totalAmount ?? Number(full.totalAmount),
            syncStatus: 'SUCCESS',
            syncError: null,
          },
          include: CN_INCLUDE,
        });
        return serCn(synced);
      } catch (e) {
        // No draft is kept without accounting's numbers: remove it and let the user try again.
        await this.releaseCreditedQty(full.id);
        await this.prisma.creditNote.delete({ where: { id: full.id } });
        throw e;
      }
    }

    await this.releaseCreditedQty(full.id);
    await this.prisma.creditNote.delete({ where: { id: full.id } });
    throw conflict(
      notInAccountingMessage(
        notInAccountingYet([
          { label: 'Customer', name: full.customer.name, erpName: full.customer.erpName },
          { label: 'Invoice', name: full.salesInvoice.code, erpName: full.salesInvoice.erpName },
          ...full.items.flatMap((l) => [
            { label: 'Item', name: l.item.itemCode, erpName: l.item.erpName },
            { label: 'Unit', name: l.uom.name, erpName: l.uom.erpName },
          ]),
        ]),
      ),
    );
  }

  /**
   * Deletes a credit note draft: accounting's draft is removed first (if it has one), then ours is kept
   * with the status DELETED (number and history stay, hidden from lists) and its quantity is given back.
   */
  async deleteCreditNote(actorId: string, id: string, ctx: RequestContext) {
    const co = await this.readyCompany();
    const doc = await this.prisma.creditNote.findUnique({ where: { id } });
    if (!doc) throw notFound('Credit note');
    if (doc.status !== 'DRAFT')
      throw conflict('Only a draft can be deleted. Cancel a submitted credit note instead.');
    if (doc.erpName) {
      await this.engine.request(
        'POST',
        `/credit-notes/${id}/discard`,
        { correlationId: ctx.correlationId ?? id, tenantId: co.id, actingUserId: actorId },
        { erpName: doc.erpName },
      );
    }
    await this.releaseCreditedQty(id);
    await this.prisma.creditNote.update({
      where: { id },
      data: {
        status: 'DELETED',
        deletedAt: new Date(),
        deletedById: actorId,
        code: codeAfterDelete(doc),
      },
    });
    return { id, code: doc.code, status: 'DELETED' as const };
  }

  async submitCreditNote(actorId: string, id: string, ctx: RequestContext) {
    const co = await this.readyCompany();
    const updated = await this.prisma.$transaction(async (tx) => {
      const cn = await tx.creditNote.findUnique({ where: { id } });
      if (!cn) throw notFound('Credit note');
      if (cn.status !== 'DRAFT') throw conflict('Only DRAFT credit notes can be submitted');
      // the books may have been locked since the draft was saved
      await assertBooksOpen(tx, cn.companyId, cn.postingDate, 'Credit note');
      if (cn.syncStatus !== 'SUCCESS') throw conflict(DRAFT_NOT_CONFIRMED);

      const si = await tx.salesInvoice.findUniqueOrThrow({ where: { id: cn.salesInvoiceId } });
      const nextOutstanding = Math.max(
        0,
        round2(Number(si.outstandingAmount) - Number(cn.totalAmount)),
      );
      await tx.salesInvoice.update({
        where: { id: si.id },
        data: { outstandingAmount: nextOutstanding },
      });

      await this.bringGoodsIn(tx, cn);

      const res = await tx.creditNote.update({
        where: { id },
        data: { status: 'SUBMITTED', syncStatus: 'PENDING', syncError: null },
        include: CN_INCLUDE,
      });
      await this.enqueue(tx, co.id, CREDIT_NOTE_ENTITY, id, actorId, ctx);
      return res;
    });
    this.worker.nudge();
    return serCn(updated);
  }

  async retryCreditNoteSync(id: string) {
    await this.getCreditNote(id);
    await this.retry(CREDIT_NOTE_ENTITY, id);
    return this.getCreditNote(id);
  }

  // ---- Customer Payments ----

  /** One page of this list (the full list above stays for pick-lists). */
  async listPagePayments(q: DocPageQuery): Promise<DocPage<ReturnType<typeof serRec>>> {
    const { page, pageSize, skip, take } = pageWindow(q);
    const where = pageWhere<Prisma.CustomerPaymentWhereInput>(q, 'customer');
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.customerPayment.findMany({
        where,
        include: REC_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.customerPayment.count({ where }),
    ]);
    return { docs: rows.map(serRec), total, page, pageSize };
  }

  async listPayments() {
    const rows = await this.prisma.customerPayment.findMany({
      include: REC_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(serRec);
  }

  async getPayment(id: string) {
    const row = await this.prisma.customerPayment.findUnique({
      where: { id },
      include: REC_INCLUDE,
    });
    if (!row) throw notFound('Customer payment');
    return serRec(row);
  }

  async createPayment(actorId: string, dto: CreateCustomerPaymentDto) {
    const co = await this.readyCompany();
    const created = await this.prisma.$transaction(async (tx) => {
      const cust = await tx.customer.findUnique({ where: { id: dto.customerId } });
      if (!cust) throw notFound('Customer');
      if (!cust.isActive) throw conflict(`Customer "${cust.name}" is disabled`);
      requireInAccounting('Customer', cust);

      // nothing changes hands when credit covers it all, so there is no bank or reference to ask for
      const uses = (dto.advanceUses ?? []).map((u) => ({
        advanceId: u.advanceId,
        billId: u.salesInvoiceId,
        amount: u.amount,
      }));
      // an advance from the old software moved its money there: only the party balance is booked
      if (dto.isOpening && (dto.allocations.length || uses.length || !dto.amount)) {
        throw invalid('An advance from the old software has an amount and nothing else against it');
      }
      if (dto.modeOfPayment !== 'Cash' && dto.amount > 0 && !dto.isOpening) {
        if (!dto.bankAccountId) throw invalid(`bankAccountId is required for ${dto.modeOfPayment}`);
        // Accounting refuses a bank, cheque or UPI entry without these, so ask for them now.
        if (!dto.referenceNo?.trim() || !dto.referenceDate)
          throw invalid(
            `A ${dto.modeOfPayment} payment needs a reference number (cheque no., UTR or UPI reference) and its date`,
          );
        const bank = await tx.companyBankAccount.findUnique({ where: { id: dto.bankAccountId } });
        if (!bank) throw notFound('Company bank account');
        if (!bank.isActive) throw conflict(`Bank account "${bank.accountName}" is disabled`);
      }

      const sumAlloc = round2(dto.allocations.reduce((s, a) => s + a.allocatedAmount, 0));
      if (sumAlloc > round2(dto.amount)) {
        throw invalid(`Sum of allocations (${sumAlloc}) is more than the amount (${dto.amount})`);
      }
      // money beyond the bills is an advance
      const advanceAmount = round2(dto.amount - sumAlloc);
      if (advanceAmount > 0 && (uses.length || dto.allocations.some((a) => a.allocatedAmount < 0))) {
        throw invalid('Use the credit or advance on its own bills first: it cannot add a new advance');
      }
      if (!advanceAmount && !dto.allocations.length && !uses.length) {
        throw invalid('Enter what this settles, or an advance amount');
      }

      for (const a of dto.allocations) {
        const si = await tx.salesInvoice.findUnique({ where: { id: a.salesInvoiceId } });
        if (!si) throw notFound('Sales invoice');
        if (si.customerId !== dto.customerId)
          throw invalid('Invoice belongs to a different customer');
        if (si.status !== 'SUBMITTED') throw conflict(`Invoice ${si.code} is not SUBMITTED`);
        assertNotBefore(
          dto.postingDate,
          si.postingDate,
          `Receipt date ${dto.postingDate} is before the date of ${si.code} (${si.postingDate.toISOString().slice(0, 10)})`,
        );
        // nothing paid but TDS kept: only where an advance on this receipt settles the rest
        const off = writeOff(a);
        const tdsOnly =
          a.allocatedAmount === 0 && !!a.tdsAmount && uses.some((u) => u.billId === a.salesInvoiceId);
        // a minus line takes back credit the customer holds on that bill
        if (a.allocatedAmount <= 0 && !tdsOnly && !(a.allocatedAmount === 0 && off > 0)) {
          if (!a.allocatedAmount) throw invalid(`Enter an amount against ${si.code}`);
          if (a.tdsAmount || off)
            throw invalid(`No TDS, kasar or discount can be taken on credit used from ${si.code}`);
          const credit = await this.creditOn(tx, si);
          if (round2(-a.allocatedAmount) > credit)
            throw invalid(`${si.code} does not have that much credit (${credit} available)`);
          continue;
        }
        const tds = a.tdsAmount ?? 0;
        // Cash plus the TDS the customer kept both settle the invoice.
        if (round2(a.allocatedAmount + tds + off) > Number(si.outstandingAmount)) {
          throw invalid(
            `Amount plus TDS, kasar and discount exceeds outstanding (${si.outstandingAmount}) on ${si.code}`,
          );
        }
        const tdsProblem = customerTdsProblem(tds, Number(si.subtotal));
        if (tdsProblem) throw invalid(`${si.code}: ${tdsProblem}`);
      }
      if (dto.advanceGstRate) {
        // GST sits inside the whole receipt, so it cannot also settle bills
        if (!advanceAmount || dto.allocations.length || uses.length || dto.isOpening) {
          throw invalid('GST on an advance goes on a receipt that is only an advance');
        }
        if (cust.gstCategory === 'OVERSEAS') {
          throw invalid('GST on an export advance is not handled here');
        }
      }
      const totalTds = round2(dto.allocations.reduce((s, a) => s + (a.tdsAmount ?? 0), 0));
      // with no money, TDS is booked by itself, which only works beside an advance
      const off = writeOffTotals(dto.allocations);
      if (
        (totalTds > 0 || writeOff(off) > 0) &&
        dto.amount === 0 &&
        dto.allocations.some((a) => a.allocatedAmount !== 0)
      )
        throw invalid('TDS, kasar and discount cannot go on a receipt that only uses credit');

      await checkAdvanceUses(tx, 'sales', {
        partyId: dto.customerId,
        postingDate: dto.postingDate,
        uses,
        settledByMoney: new Map(
          dto.allocations.map((a) => [a.salesInvoiceId, a.allocatedAmount + (a.tdsAmount ?? 0) + writeOff(a)]),
        ),
      });

      await assertBooksOpen(tx, co.id, dto.postingDate, 'Customer receipt');
      assertNotFuture(dto.postingDate, 'Customer receipt');
      const code = await nextDocCode(tx, co.id, 'REC');
      return tx.customerPayment.create({
        data: {
          companyId: co.id,
          code,
          customerId: dto.customerId,
          postingDate: new Date(dto.postingDate),
          modeOfPayment: dto.modeOfPayment,
          bankAccountId: dto.amount > 0 && !dto.isOpening ? (dto.bankAccountId ?? null) : null,
          advanceAmount,
          advanceGstRate: dto.advanceGstRate || null,
          isOpening: dto.isOpening ?? false,
          advanceUses: {
            create: uses.map((u) => ({
              advanceId: u.advanceId,
              salesInvoiceId: u.billId,
              amount: u.amount,
            })),
          },
          amount: dto.amount,
          tdsAmount: totalTds,
          ...off,
          referenceNo: dto.referenceNo ?? null,
          referenceDate: dto.referenceDate ? new Date(dto.referenceDate) : null,
          notes: dto.notes ?? null,
          createdById: actorId,
          allocations: {
            create: dto.allocations.map((a) => ({
              salesInvoiceId: a.salesInvoiceId,
              allocatedAmount: a.allocatedAmount,
              tdsAmount: a.tdsAmount ?? 0,
              kasarAmount: a.kasarAmount ?? 0,
              discountAmount: a.discountAmount ?? 0,
            })),
          },
        },
        include: REC_INCLUDE,
      });
    });
    return serRec(created);
  }

  async submitPayment(actorId: string, id: string, ctx: RequestContext) {
    const co = await this.readyCompany();
    const updated = await this.prisma.$transaction(async (tx) => {
      const pay = await tx.customerPayment.findUnique({
        where: { id },
        include: { allocations: true },
      });
      if (!pay) throw notFound('Customer payment');
      if (pay.status !== 'DRAFT') throw conflict('Only DRAFT payments can be submitted');
      // the books may have been locked since the draft was saved
      await assertBooksOpen(tx, pay.companyId, pay.postingDate, 'Customer receipt');
      requireInAccounting(
        'Customer',
        await tx.customer.findUniqueOrThrow({ where: { id: pay.customerId } }),
      );

      for (const a of pay.allocations) {
        const settled = round2(Number(a.allocatedAmount) + Number(a.tdsAmount) + writeOff(a));
        // Atomic decrement first, then check: two payments submitted at once cannot both pass.
        const si = await tx.salesInvoice.update({
          where: { id: a.salesInvoiceId },
          // credit used lowers "paid" on the document holding it; nothing was due there
          data: {
            paidAmount: { increment: settled },
            ...(settled > 0 ? { outstandingAmount: { decrement: settled } } : {}),
          },
        });
        if (settled < 0 && (await this.creditOn(tx, si, true)) < 0) {
          throw conflict(`${si.code} no longer has that much credit`);
        }
        if (settled > 0 && Number(si.outstandingAmount) < 0) {
          throw conflict(`Allocated amount exceeds remaining outstanding on ${si.code}`);
        }
      }

      await applyAdvanceUses(tx, 'sales', id);

      const res = await tx.customerPayment.update({
        where: { id },
        data: { status: 'SUBMITTED', syncStatus: 'PENDING', syncError: null },
        include: REC_INCLUDE,
      });
      await this.enqueue(tx, co.id, CUSTOMER_PAYMENT_ENTITY, id, actorId, ctx);
      return res;
    });
    this.worker.nudge();
    return serRec(updated);
  }

  /**
   * Corrects how a receipt was made (mode, bank account, reference) after accounting refused it, then
   * sends it again. Only a submitted one whose sending failed; the amount and what it settles stay.
   */
  async fixPaymentDetails(id: string, dto: FixPaymentDetailsDto) {
    const pay = await this.prisma.customerPayment.findUnique({ where: { id } });
    if (!pay) throw notFound('Customer payment');
    if (pay.status !== 'SUBMITTED' || !['FAILED', 'RETRY_REQUIRED'].includes(pay.syncStatus))
      throw conflict('Only a submitted receipt that accounting did not accept can be corrected here');
    if (dto.modeOfPayment !== 'Cash') {
      if (!dto.bankAccountId) throw invalid(`bankAccountId is required for ${dto.modeOfPayment}`);
      const bank = await this.prisma.companyBankAccount.findUnique({ where: { id: dto.bankAccountId } });
      if (!bank) throw notFound('Company bank account');
      if (!bank.isActive) throw conflict(`Bank account "${bank.accountName}" is disabled`);
      if (!dto.referenceNo?.trim() || !dto.referenceDate)
        throw invalid(
          `A ${dto.modeOfPayment} payment needs a reference number (cheque no., UTR or UPI reference) and its date`,
        );
    }
    await this.prisma.customerPayment.update({
      where: { id },
      data: {
        modeOfPayment: dto.modeOfPayment,
        bankAccountId: dto.modeOfPayment === 'Cash' ? null : dto.bankAccountId,
        referenceNo: dto.referenceNo?.trim() || null,
        referenceDate: dto.referenceDate ? new Date(dto.referenceDate) : null,
      },
    });
    await this.retry(CUSTOMER_PAYMENT_ENTITY, id);
    return this.getPayment(id);
  }

  async retryPaymentSync(id: string) {
    await this.getPayment(id);
    await this.retry(CUSTOMER_PAYMENT_ENTITY, id);
    return this.getPayment(id);
  }

  // ---- Helpers ----

  /**
   * Refuses an invoice that would take a customer past their credit limit. What counts: what the
   * customer still owes on submitted invoices, plus every other draft invoice (it will be owed soon),
   * plus this invoice. A lock per customer makes two people saving at once check one after the other.
   */
  private async assertWithinCreditLimit(
    tx: Prisma.TransactionClient,
    cust: { id: string; creditLimit: Prisma.Decimal | null },
    amount: number,
    excludeInvoiceId?: string,
  ) {
    if (cust.creditLimit === null || Number(cust.creditLimit) <= 0) return;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`credit:${cust.id}`}))`;
    const [owed, drafts] = await Promise.all([
      tx.salesInvoice.aggregate({
        where: { customerId: cust.id, status: 'SUBMITTED' },
        _sum: { outstandingAmount: true },
      }),
      tx.salesInvoice.aggregate({
        where: {
          customerId: cust.id,
          status: 'DRAFT',
          ...(excludeInvoiceId ? { id: { not: excludeInvoiceId } } : {}),
        },
        _sum: { totalAmount: true },
      }),
    ]);
    const owedAmt = round2(Number(owed._sum.outstandingAmount ?? 0));
    const draftAmt = round2(Number(drafts._sum.totalAmount ?? 0));
    const limit = Number(cust.creditLimit);
    if (round2(owedAmt + draftAmt + amount) > limit) {
      throw conflict(
        `Credit limit of ${limit} would be exceeded: ${owedAmt} is owed on submitted invoices, ${draftAmt} is in other draft invoices, and this invoice is ${amount}`,
      );
    }
  }


  /**
   * Takes a bill line's quantity back from the delivery line and from the order line it also counted against
   * (never below zero).
   */
  private async giveBackBilledQty(
    db: Prisma.TransactionClient,
    l: { dlnItemId: string | null; soItemId: string | null; qty: Prisma.Decimal | number },
  ) {
    let orderLine = l.soItemId;
    const back = (billed: Prisma.Decimal) =>
      Math.max(0, Math.round((Number(billed) - Number(l.qty)) * 1000) / 1000);
    if (l.dlnItemId) {
      const row = await db.deliveryNoteItem.findUnique({ where: { id: l.dlnItemId } });
      if (row) {
        await db.deliveryNoteItem.update({
          where: { id: row.id },
          data: { billedQty: back(row.billedQty) },
        });
        orderLine = orderLine ?? row.soItemId;
      }
    }
    if (orderLine) {
      const row = await db.salesOrderItem.findUnique({ where: { id: orderLine } });
      if (row) {
        await db.salesOrderItem.update({ where: { id: row.id }, data: { billedQty: back(row.billedQty) } });
      }
    }
  }

  /** Gives the quantity back when a credit note is removed (the accounting engine refused it). */
  /** What can still come back on a delivery line: delivered, less returned, less other drafts (returns and notes). */
  private async deliveryLineOpenToReturn(tx: Tx, dlnItemId: string): Promise<number> {
    const row = await tx.deliveryNoteItem.findUniqueOrThrow({ where: { id: dlnItemId } });
    const draftReturns = await tx.salesReturnItem.aggregate({
      _sum: { qty: true },
      where: { dlnItemId, salesReturn: { status: 'DRAFT' } },
    });
    const draftNotes = await tx.creditNoteItem.aggregate({
      _sum: { goodsBackQty: true },
      where: { siItem: { dlnItemId }, creditNote: { status: 'DRAFT' } },
    });
    return (
      Number(row.qty) -
      Number(row.returnedQty) -
      Number(draftReturns._sum.qty ?? 0) -
      Number(draftNotes._sum.goodsBackQty ?? 0)
    );
  }

  /** Submitting a credit note: the goods that came back go into stock and count as returned on the delivery line. */
  /** A direct invoice's goods can come back only if the invoice really took them out of stock. */
  private async assertDirectGoodsCanComeBack(
    tx: Tx,
    si: { id: string; warehouseId: string | null },
    itemId: string,
  ) {
    const item = await tx.item.findUniqueOrThrow({ where: { id: itemId } });
    if (item.itemType !== 'GOODS') throw invalid('Only goods can come back, not a service');
    const took = si.warehouseId
      ? await tx.stockLedgerEntry.count({
          where: { voucherType: 'SALES_INVOICE', voucherId: si.id, isReversal: false },
        })
      : 0;
    if (!took)
      throw invalid(
        'This invoice never took its goods out of stock, so none can come back. Take its stock out first (Inventory, older documents)',
      );
  }

  private async bringGoodsIn(tx: Tx, cn: { id: string; companyId: string; postingDate: Date }) {
    const lines = await tx.creditNoteItem.findMany({
      where: { creditNoteId: cn.id, goodsBackQty: { gt: 0 } },
      include: {
        siItem: { include: { dlnItem: { include: { deliveryNote: true } }, salesInvoice: true } },
      },
    });
    for (const l of lines) {
      const dlnItem = l.siItem.dlnItem;
      // A direct invoice (no delivery) took its goods from the invoice's own warehouse, so they return there.
      const warehouseId = dlnItem
        ? dlnItem.deliveryNote.warehouseId
        : l.siItem.salesInvoice.warehouseId;
      if (!warehouseId) throw conflict('This invoice has no warehouse recorded, so its goods cannot come back');
      await lockStock(tx, cn.companyId, l.itemId, warehouseId);
      if (dlnItem) {
        const after = await tx.deliveryNoteItem.update({
          where: { id: dlnItem.id },
          data: { returnedQty: { increment: l.goodsBackQty } },
        });
        if (Number(after.returnedQty) > Number(after.qty)) {
          throw conflict('More goods came back than were delivered on that delivery line');
        }
      }
      await tx.stockLedgerEntry.create({
        data: {
          companyId: cn.companyId,
          itemId: l.itemId,
          warehouseId,
          uomId: l.uomId,
          lotNumber: (dlnItem?.lotNumber ?? l.siItem.lotNumber) ?? '',
          voucherType: 'CREDIT_NOTE',
          voucherId: cn.id,
          qtyDelta: Number(l.goodsBackQty),
          rate: l.rate,
          postingDate: cn.postingDate,
        },
      });
    }
  }

  /** Cancelling a submitted credit note: the goods that came back leave stock again. */
  private async takeGoodsBackOut(
    tx: Tx,
    note: { id: string; companyId: string; items: { siItemId: string; goodsBackQty: Prisma.Decimal }[] },
  ) {
    const back = note.items.filter((l) => Number(l.goodsBackQty) > 0);
    if (back.length === 0) return;
    const settings = await tx.companySettings.findUnique({ where: { companyId: note.companyId } });
    await reverseStock(tx, 'CREDIT_NOTE', note.id, Boolean(settings?.negativeStockAllowed));
    for (const l of back) {
      const siItem = await tx.salesInvoiceItem.findUniqueOrThrow({ where: { id: l.siItemId } });
      if (siItem.dlnItemId) {
        await tx.deliveryNoteItem.update({
          where: { id: siItem.dlnItemId },
          data: { returnedQty: { decrement: l.goodsBackQty } },
        });
      }
    }
  }

  private async releaseCreditedQty(creditNoteId: string) {
    const items = await this.prisma.creditNoteItem.findMany({
      where: { creditNoteId, creditNote: { rateOnly: false } },
    });
    for (const l of items) {
      await this.prisma.salesInvoiceItem.update({
        where: { id: l.siItemId },
        data: { creditedQty: { decrement: l.qty } },
      });
    }
  }

  // ---- Cancel (ADR-010: cancel and correction rule) ----

  /**
   * Cancels an invoice directly. Allowed only on the day it was made, with no payment, no note and
   * the books open; otherwise correct it with a credit note (and a new invoice if needed).
   */
  async cancelInvoice(actorId: string, id: string, reason: string, ctx: RequestContext) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const inv = await tx.salesInvoice.findUnique({ where: { id }, include: { items: true } });
      if (!inv) throw notFound('Sales invoice');
      if (inv.status === 'CANCELLED') throw conflict('Sales invoice is already cancelled');
      if (inv.status === 'SUBMITTED') {
        await assertBooksOpen(tx, inv.companyId, inv.postingDate, 'Sales invoice');
        const notes = await tx.creditNote.count({
          where: { salesInvoiceId: id, status: { notIn: ['CANCELLED', 'DELETED'] } },
        });
        const problem = directInvoiceCancelProblem({
          // an opening bill can have no credit or debit note, so a wrong one is cancelled on any day
          createdAt: inv.isOpening ? new Date() : inv.createdAt,
          now: new Date(),
          hasPayment: Number(inv.paidAmount) > 0,
          hasNotes: notes > 0,
          noteName: 'credit note',
        });
        if (problem) throw conflict(problem);
      } else {
        const notes = await tx.creditNote.count({
          where: { salesInvoiceId: id, status: { notIn: ['CANCELLED', 'DELETED'] } },
        });
        if (notes > 0) throw conflict('Cancel its credit notes first');
      }
      // Give the quantity back to the receipt/delivery (or order) lines it was billed against.
      for (const l of inv.items) await this.giveBackBilledQty(tx, l);
      if (inv.status === 'SUBMITTED') {
        // Goods this invoice took out of stock come back.
        const settings = await tx.companySettings.findUnique({ where: { companyId: inv.companyId } });
        await reverseStock(tx, 'SALES_INVOICE', inv.id, Boolean(settings?.negativeStockAllowed));
      }
      const res = await tx.salesInvoice.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          outstandingAmount: 0,
          cancelledAt: new Date(),
          cancelledById: actorId,
          cancelReason: reason,
          ...(inv.status === 'SUBMITTED' ? { syncStatus: 'PENDING', syncError: null } : {}),
        },
        include: SI_INCLUDE,
      });
      if (inv.status === 'SUBMITTED') {
        const co = await tx.company.findUniqueOrThrow({ where: { id: inv.companyId } });
        await this.enqueue(tx, co.id, SALES_INVOICE_ENTITY, id, actorId, ctx);
      }
      return res;
    });
    this.worker.nudge();
    return serSi(updated);
  }

  /** Cancels a credit note: the invoice balance and the note quantity come back. Blocked in a locked period. */
  async cancelNote(actorId: string, id: string, reason: string, ctx: RequestContext) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const note = await tx.creditNote.findUnique({ where: { id }, include: { items: true } });
      if (!note) throw notFound('Credit note');
      if (note.status === 'CANCELLED') throw conflict('Credit note is already cancelled');
      if (note.status === 'SUBMITTED') {
        await assertBooksOpen(tx, note.companyId, note.postingDate, 'Credit note');
        // accounting ties the entry that used the credit to this note, so that one goes first
        const used = await tx.customerPaymentAllocation.findFirst({
          where: {
            salesInvoiceId: note.salesInvoiceId,
            allocatedAmount: { lt: 0 },
            customerPayment: { status: 'SUBMITTED' },
          },
          select: { customerPayment: { select: { code: true } } },
        });
        if (used) {
          throw conflict(`Its credit was used in ${used.customerPayment.code}: cancel that receipt first`);
        }
        const inv = await tx.salesInvoice.findUniqueOrThrow({ where: { id: note.salesInvoiceId } });
        const others = await tx.creditNote.aggregate({
          where: { salesInvoiceId: inv.id, status: 'SUBMITTED', id: { not: id } },
          _sum: { totalAmount: true },
        });
        const cap = Math.max(
          0,
          round2(
            Number(inv.totalAmount) - Number(inv.paidAmount) - Number(others._sum.totalAmount ?? 0),
          ),
        );
        const restored = Math.min(
          round2(Number(inv.outstandingAmount) + Number(note.totalAmount)),
          cap,
        );
        await tx.salesInvoice.update({
          where: { id: inv.id },
          data: { outstandingAmount: restored },
        });
      }
      if (note.status === 'SUBMITTED') await this.takeGoodsBackOut(tx, note);
      for (const l of note.rateOnly ? [] : note.items) {
        await tx.salesInvoiceItem.update({
          where: { id: l.siItemId },
          data: { creditedQty: { decrement: l.qty } },
        });
      }
      const res = await tx.creditNote.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelledById: actorId,
          cancelReason: reason,
          ...(note.status === 'SUBMITTED' ? { syncStatus: 'PENDING', syncError: null } : {}),
        },
        include: CN_INCLUDE,
      });
      if (note.status === 'SUBMITTED') {
        const co = await tx.company.findUniqueOrThrow({ where: { id: note.companyId } });
        await this.enqueue(tx, co.id, CREDIT_NOTE_ENTITY, id, actorId, ctx);
      }
      return res;
    });
    this.worker.nudge();
    return serCn(updated);
  }

  /** Cancels a customer receipt: the invoices it settled become unpaid again. */
  async cancelPayment(actorId: string, id: string, reason: string, ctx: RequestContext) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const pay = await tx.customerPayment.findUnique({
        where: { id },
        include: { allocations: true },
      });
      if (!pay) throw notFound('Customer receipt');
      if (pay.status === 'CANCELLED') throw conflict('Customer receipt is already cancelled');
      if (pay.status === 'SUBMITTED') {
        if (Number(pay.advanceUsed) > 0) {
          throw conflict('Its advance has been set against bills: cancel those receipts first');
        }
        await undoAdvanceUses(tx, 'sales', id);
        await assertBooksOpen(tx, pay.companyId, pay.postingDate, 'Customer receipt');

        for (const a of pay.allocations) {
          const settled = round2(Number(a.allocatedAmount) + Number(a.tdsAmount) + writeOff(a));
          await tx.salesInvoice.update({
            where: { id: a.salesInvoiceId },
            data: {
              paidAmount: { decrement: settled },
              ...(settled > 0 ? { outstandingAmount: { increment: settled } } : {}),
            },
          });
        }
      }
      const res = await tx.customerPayment.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelledById: actorId,
          cancelReason: reason,
          ...(pay.status === 'SUBMITTED' ? { syncStatus: 'PENDING', syncError: null } : {}),
        },
        include: REC_INCLUDE,
      });
      if (pay.status === 'SUBMITTED') {
        const co = await tx.company.findUniqueOrThrow({ where: { id: pay.companyId } });
        await this.enqueue(tx, co.id, CUSTOMER_PAYMENT_ENTITY, id, actorId, ctx);
      }
      return res;
    });
    this.worker.nudge();
    return serRec(updated);
  }

  /**
   * Credit the party holds on a bill: what was paid plus notes, beyond what was payable.
   * `signed` keeps a shortfall as a minus figure, to catch credit used twice.
   */
  private async creditOn(
    tx: Prisma.TransactionClient,
    doc: { id: string; paidAmount: Prisma.Decimal; totalAmount: Prisma.Decimal },
    signed = false,
  ) {
    const notes = await tx.creditNote.aggregate({
      where: { salesInvoiceId: doc.id, status: 'SUBMITTED', syncStatus: 'SUCCESS' },
      _sum: { totalAmount: true },
    });
    const credit = round2(
      Number(doc.paidAmount) + Number(notes._sum.totalAmount ?? 0) - Number(doc.totalAmount),
    );
    return signed ? credit : Math.max(0, credit);
  }

  private async readyCompany(): Promise<Company> {
    const company = await selectedCompany(this.prisma);
    if (!company) throw notFound('Company (none set up yet)');
    if (!company.accountingReadyAt) {
      throw conflict('The company is not ready in accounting yet: wait for its sync to succeed');
    }
    return company;
  }

  private enqueue(
    tx: Tx,
    companyId: string,
    entityType: string,
    entityId: string,
    actorId: string,
    ctx: RequestContext,
  ) {
    return this.outbox.enqueue(tx, {
      tenantId: companyId,
      entityType,
      entityId,
      operation: SALES_UPSERT,
      payload: {},
      createdById: actorId,
      correlationId: ctx.correlationId,
      // e.g. a cancel after accounting refused the document
      replaceFailed: true,
    });
  }

  /**
   * Counts each invoice line against its delivery-note line (or its sales-order line when there is
   * no delivery) and rejects an invoice that would bill more than was delivered / ordered, plus the
   * company tolerance. The increment is atomic, so two invoices saved at once cannot both pass.
   */
  private async reserveBilledQty(
    tx: Prisma.TransactionClient,
    lines: { dlnItemId: string | null; soItemId: string | null; itemId: string; qty: number }[],
    tolerancePercent: number,
  ) {
    for (const l of lines) {
      if (l.dlnItemId) {
        const row = await tx.deliveryNoteItem.findUnique({ where: { id: l.dlnItemId } });
        if (!row) throw notFound('Delivery note line');
        if (row.itemId !== l.itemId)
          throw invalid('Invoice line item differs from the delivery line item');
        const after = await tx.deliveryNoteItem.update({
          where: { id: l.dlnItemId },
          data: { billedQty: { increment: l.qty } },
        });
        const problem = billQtyProblem({
          requested: l.qty,
          // Invoiced against what was delivered and kept: goods the customer already sent back cannot
          // be invoiced (once invoiced, a return is settled by a credit note).
          available: Math.max(0, Number(row.qty) - Number(row.returnedQty)),
          alreadyBilled: Number(after.billedQty) - l.qty,
          tolerancePercent,
          basis: 'delivered',
        });
        if (problem) throw invalid(problem);
        // The order line it came from counts it too, so the order cannot be invoiced for it again.
        l.soItemId = l.soItemId ?? row.soItemId;
      }
      if (l.soItemId) {
        const row = await tx.salesOrderItem.findUnique({ where: { id: l.soItemId } });
        if (!row) throw notFound('Sales order line');
        if (row.itemId !== l.itemId)
          throw invalid('Invoice line item differs from the order line item');
        const after = await tx.salesOrderItem.update({
          where: { id: l.soItemId },
          data: { billedQty: { increment: l.qty } },
        });
        const problem = billQtyProblem({
          requested: l.qty,
          available: Number(row.qty),
          alreadyBilled: Number(after.billedQty) - l.qty,
          tolerancePercent,
          basis: 'ordered',
        });
        if (problem) throw invalid(problem);
      }
    }
  }

  /** Gives the quantity back when an invoice is removed (the accounting engine refused it). */
  private async releaseBilledQty(invoiceId: string) {
    const items = await this.prisma.salesInvoiceItem.findMany({
      where: { salesInvoiceId: invoiceId },
    });
    for (const l of items) await this.giveBackBilledQty(this.prisma, l);
  }

  private async retry(entityType: string, entityId: string) {
    const jobs = await this.prisma.syncJob.findMany({
      where: { entityType, entityId, status: { in: ['FAILED', 'RETRY_REQUIRED'] } },
      select: { id: true },
    });
    if (!jobs.length) throw conflict('Nothing to retry: no failed sync for this record');
    for (const j of jobs) await this.worker.retry(j.id);
  }
}

function resolveGstRate(
  rates: {
    validFrom: Date;
    minNetRate: Prisma.Decimal;
    maxNetRate: Prisma.Decimal | null;
    gstRate: Prisma.Decimal;
    gstTreatment: string;
  }[],
  postingDate: Date,
  unitRate: number,
): number {
  const active = rates.filter((r) => r.validFrom <= postingDate);
  const match = active.find(
    (r) =>
      unitRate >= Number(r.minNetRate) &&
      (r.maxNetRate === null || unitRate <= Number(r.maxNetRate)),
  );
  if (!match || match.gstTreatment !== 'TAXABLE') return 0;
  return Number(match.gstRate);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function serSi<
  T extends {
    subtotal: Prisma.Decimal;
    cgstAmount: Prisma.Decimal;
    sgstAmount: Prisma.Decimal;
    igstAmount: Prisma.Decimal;
    totalAmount: Prisma.Decimal;
    paidAmount: Prisma.Decimal;
    outstandingAmount: Prisma.Decimal;
    status: string;
    creditNotes?: { totalAmount: Prisma.Decimal }[];
  },
>(d: T) {
  const { creditNotes, ...rest } = d;
  const credit = round2(
    Number(d.paidAmount) +
      (creditNotes ?? []).reduce((sum, n) => sum + Number(n.totalAmount), 0) -
      Number(d.totalAmount),
  );
  return {
    ...rest,
    subtotal: Number(d.subtotal),
    cgstAmount: Number(d.cgstAmount),
    sgstAmount: Number(d.sgstAmount),
    igstAmount: Number(d.igstAmount),
    totalAmount: Number(d.totalAmount),
    paidAmount: Number(d.paidAmount),
    outstandingAmount: Number(d.outstandingAmount),
    // only a submitted bill can hold credit
    creditAmount: d.status === 'SUBMITTED' ? Math.max(0, credit) : 0,
  };
}

function serCn<
  T extends {
    subtotal: Prisma.Decimal;
    cgstAmount: Prisma.Decimal;
    sgstAmount: Prisma.Decimal;
    igstAmount: Prisma.Decimal;
    totalAmount: Prisma.Decimal;
  },
>(d: T) {
  return {
    ...d,
    subtotal: Number(d.subtotal),
    cgstAmount: Number(d.cgstAmount),
    sgstAmount: Number(d.sgstAmount),
    igstAmount: Number(d.igstAmount),
    totalAmount: Number(d.totalAmount),
    ...noteExcess(d, 'salesInvoice'),
  };
}

function serRec<
  T extends {
    amount: Prisma.Decimal;
    kasarAmount: Prisma.Decimal;
    discountAmount: Prisma.Decimal;
    tdsAmount: Prisma.Decimal;
    advanceAmount: Prisma.Decimal;
    advanceUsed: Prisma.Decimal;
    advanceGstRate: Prisma.Decimal | null;
    advanceUses?: { amount: Prisma.Decimal }[];
  },
>(d: T) {
  return {
    ...d,
    amount: Number(d.amount),
    kasarAmount: Number(d.kasarAmount),
    discountAmount: Number(d.discountAmount),
    tdsAmount: Number(d.tdsAmount),
    advanceAmount: Number(d.advanceAmount),
    advanceGstRate: d.advanceGstRate == null ? null : Number(d.advanceGstRate),
    advanceUsed: Number(d.advanceUsed),
    advanceUses: d.advanceUses?.map((u) => ({ ...u, amount: Number(u.amount) })),
  };
}

function notFound(what: string): AppError {
  return new AppError(ErrorCode.NOT_FOUND, `${what} not found`, HttpStatus.NOT_FOUND);
}

function conflict(message: string): AppError {
  return new AppError(ErrorCode.CONFLICT_STATE, message, HttpStatus.CONFLICT);
}

function invalid(message: string): AppError {
  return new AppError(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST);
}

/**
 * For a draft note: how much of it is more than what its invoice still owes. That part cannot reduce
 * the invoice, so it becomes credit with the party; the screen says so before the note is submitted.
 */
function noteExcess(d: object, invoiceKey: string) {
  const n = d as {
    status?: string;
    totalAmount: Prisma.Decimal;
    [k: string]: unknown;
  };
  const inv = n[invoiceKey] as { outstandingAmount?: Prisma.Decimal | number } | null | undefined;
  if (!inv || inv.outstandingAmount === undefined) return {};
  const outstanding = Number(inv.outstandingAmount);
  return {
    [invoiceKey]: { ...inv, outstandingAmount: outstanding },
    excessOverOwed:
      n.status === 'DRAFT' ? Math.max(0, round2(Number(n.totalAmount) - outstanding)) : 0,
  };
}
