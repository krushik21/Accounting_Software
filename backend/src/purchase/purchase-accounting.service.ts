import { writeOff, writeOffTotals } from '../common/write-off.js';
import { requireLots } from '../common/lot-check.js';
import {
  applyAdvanceUses,
  checkAdvanceUses,
  releaseBillAdvances,
  setAdvancesOnBill,
  undoAdvanceUses,
} from '../common/advance.js';
import { refuseImport, requireInAccounting, requireItemInAccounting } from '../common/party/party-ready.js';
import {
  decidePurchaseGst,
  decideTds,
  lowerDeductionWarnings,
  msmePaymentWarning,
  payableToSupplier,
} from '../common/tax/tax-rules.js';
import { assertNotBefore, assertNotFuture } from '../common/date-order.js';
import type { FixPaymentDetailsDto } from '../common/dto/payment-details.dto.js';
import { pageWhere, pageWindow, type DocPage, type DocPageQuery } from '../common/doc-page.js';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import type { RequestContext } from '../auth/auth.service.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { noteQtyProblem } from '../common/tax/note-quantity.js';
import { noteValueProblem } from '../common/tax/rate-note.js';
import { directInvoiceCancelProblem, tdsDepositWindowPassed } from '../common/cancel-rules.js';
import { assertBooksOpen } from '../common/books-lock.js';
import { nextDocCode } from '../common/doc-number.js';
import { billQtyProblem } from '../common/tax/bill-quantity.js';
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
  CreateDebitNoteDto,
  CreatePurchaseInvoiceDto,
  CreateSupplierPaymentDto,
} from './dto/purchase.dto.js';
import {
  DEBIT_NOTE_ENTITY,
  PURCHASE_INVOICE_ENTITY,
  PURCHASE_UPSERT,
  SUPPLIER_PAYMENT_ENTITY,
} from './purchase-sync.handler.js';
import { selectedCompany } from '../common/company-context.js';
import { reverseStock } from '../common/stock-reversal.js';
import { lockStock } from '../common/stock-lock.js';
import { directlyBilledQty, directStockLines, postInvoiceStock, requireInvoiceWarehouse } from '../common/invoice-stock.js';

type Tx = Prisma.TransactionClient;

const PI_INCLUDE = {
  debitNotes: {
    // credit is only from a final note: submitted here and accepted by accounting
    where: { status: 'SUBMITTED' as const, syncStatus: 'SUCCESS' as const },
    select: { totalAmount: true },
  },
  supplier: { select: { id: true, code: true, name: true } },
  paymentTerms: { select: { id: true, name: true, discountPercent: true, discountDays: true } },
  tdsCategory: { select: { id: true, name: true } },
  billAdvances: { select: { amount: true, advance: { select: { code: true } } } },
  items: {
    include: {
      item: { select: { id: true, itemCode: true, itemName: true, itemType: true } },
      uom: { select: { id: true, name: true } },
    },
  },
};

const DN_INCLUDE = {
  supplier: { select: { id: true, code: true, name: true } },
  purchaseInvoice: { select: { id: true, code: true, billNo: true, outstandingAmount: true } },
  items: {
    include: {
      item: { select: { id: true, itemCode: true, itemName: true } },
      uom: { select: { id: true, name: true } },
    },
  },
};

const PAY_INCLUDE = {
  supplier: { select: { id: true, code: true, name: true } },
  bankAccount: { select: { id: true, accountName: true, bankName: true } },
  advanceUses: {
    include: {
      advance: { select: { id: true, code: true } },
      purchaseInvoice: { select: { id: true, code: true } },
    },
  },
  allocations: { include: { purchaseInvoice: { select: { id: true, code: true, billNo: true } } } },
};

@Injectable()
export class PurchaseAccountingService {
  private readonly logger = new Logger(PurchaseAccountingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly worker: SyncWorkerService,
    private readonly engine: AccountingEngineClient,
  ) {}

  // ---- Purchase Invoices ----

  /** One page of this list (the full list above stays for pick-lists). */
  async listPageInvoices(q: DocPageQuery): Promise<DocPage<ReturnType<typeof serPi>>> {
    const { page, pageSize, skip, take } = pageWindow(q);
    const where = pageWhere<Prisma.PurchaseInvoiceWhereInput>(q, 'supplier', { billNo: true });
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.purchaseInvoice.findMany({
        where,
        include: PI_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.purchaseInvoice.count({ where }),
    ]);
    return { docs: rows.map(serPi), total, page, pageSize };
  }

  async listInvoices(partyId?: string) {
    const rows = await this.prisma.purchaseInvoice.findMany({
      where: { status: { not: 'DELETED' }, ...(partyId ? { supplierId: partyId } : {}) },
      include: PI_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(serPi);
  }

  async getInvoice(id: string) {
    const row = await this.prisma.purchaseInvoice.findUnique({
      where: { id },
      include: PI_INCLUDE,
    });
    if (!row) throw notFound('Purchase invoice');
    return serPi(row);
  }

  async createInvoice(actorId: string, dto: CreatePurchaseInvoiceDto, ctx: RequestContext) {
    const co = await this.readyCompany();
    /** Non-blocking tax notes returned with the invoice (TDS without PAN, MSME credit period, …). */
    const warnings: string[] = [];
    const created = await this.prisma.$transaction(async (tx) => {
      const sup = await tx.supplier.findUnique({
        where: { id: dto.supplierId },
        include: {
          addresses: { where: { addressType: 'BILLING', isPrimary: true, isActive: true } },
        },
      });
      if (!sup) throw notFound('Supplier');
      if (!sup.isActive) throw conflict(`Supplier "${sup.name}" is disabled`);
      requireInAccounting('Supplier', sup);

      const settings = await tx.companySettings.findUnique({ where: { companyId: co.id } });
      if (
        settings?.poRequiredForPurchaseInvoice &&
        !dto.purchaseOrderId &&
        !dto.items.every((l) => l.poItemId)
      ) {
        throw invalid('purchaseOrderId is required by company settings');
      }
      if (dto.purchaseOrderId) {
        const po = await tx.purchaseOrder.findUnique({ where: { id: dto.purchaseOrderId } });
        if (!po) throw notFound('Purchase order');
        if (po.supplierId !== dto.supplierId)
          throw invalid('Purchase order belongs to a different supplier');
        if (po.status === 'DRAFT' || po.status === 'CANCELLED') {
          throw conflict('Linked purchase order must be submitted');
        }
      }
      if (dto.purchaseReceiptId) {
        const pr = await tx.purchaseReceipt.findUnique({ where: { id: dto.purchaseReceiptId } });
        if (!pr) throw notFound('Purchase receipt');
        if (pr.supplierId !== dto.supplierId)
          throw invalid('Purchase receipt belongs to a different supplier');
        if (pr.status !== 'SUBMITTED') {
          throw conflict('Linked purchase receipt must be submitted');
        }
      }
      // lines may come from several orders (one bill over many orders): each must be this supplier's, submitted
      for (const l of dto.items) {
        if (!l.poItemId) continue;
        const poLine = await tx.purchaseOrderItem.findUnique({ where: { id: l.poItemId } });
        if (!poLine) throw notFound('Purchase order line');
        const lineOrder = await tx.purchaseOrder.findUnique({
          where: { id: poLine.purchaseOrderId },
        });
        if (!lineOrder || lineOrder.supplierId !== dto.supplierId) {
          throw invalid('Purchase order belongs to a different supplier');
        }
        if (lineOrder.status === 'DRAFT' || lineOrder.status === 'CANCELLED') {
          throw conflict(`Purchase order ${lineOrder.code} must be submitted`);
        }
        // what was already received on a closed order is still billed
        if (lineOrder.status === 'CLOSED' && !l.prItemId)
          throw conflict(`Purchase order ${lineOrder.code} is closed`);
      }
      if (settings?.supplierBillNoUnique) {
        const dup = await tx.purchaseInvoice.findFirst({
          where: { supplierId: dto.supplierId, billNo: dto.billNo, status: { notIn: ['CANCELLED', 'DELETED'] } },
        });
        if (dup)
          throw conflict(`Supplier bill number "${dto.billNo}" already exists for "${sup.name}"`);
      }

      refuseImport(sup);
      const supState = sup.addresses[0]?.stateCode ?? co.stateCode;
      const reverseCharge = dto.isReverseCharge ?? sup.reverseCharge;
      const gst = decidePurchaseGst({
        supplierCategory: sup.gstCategory,
        supplierStateCode: supState,
        companyStateCode: co.stateCode,
        reverseCharge,
      });
      if (gst.note) warnings.push(gst.note);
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
        // No GST on a bill of supply (composition / unregistered supplier without reverse charge).
        const gstRate =
          gst.mode === 'NONE' ? 0 : resolveGstRate(item.hsnCode.rates, postingDate, l.rate);
        const taxAmt = round2((amount * gstRate) / 100);
        const cgstAmount = intraState ? round2(taxAmt / 2) : 0;
        const sgstAmount = intraState ? round2(taxAmt - cgstAmount) : 0;
        const igstAmount = intraState ? 0 : taxAmt;
        lines.push({
          poItemId: l.poItemId ?? null,
          prItemId: l.prItemId ?? null,
          itemId: l.itemId,
          uomId: l.uomId,
          qty: l.qty,
          rate: l.rate,
          amount,
          gstRate,
          cgstAmount,
          sgstAmount,
          igstAmount,
          // s.17(5): credit is blocked when the item master says so, unless the user overrides on the bill.
          itcEligible: l.itcEligible ?? !item.itcBlocked,
          lotNumber: l.prItemId ? null : (l.lotNumber ?? null),
        });
      }
      // Goods with no receipt behind them: this bill puts them into stock, so it needs a warehouse.
      const direct = await directStockLines(tx, lines, (x) => Boolean(x.prItemId));
      if (direct.length) {
        await requireInvoiceWarehouse(tx, dto.warehouseId);
        await requireLots(tx, { companyId: co.id, warehouseId: dto.warehouseId as string, direction: 'in', lines: direct });
      }
      for (const d of direct) {
        if (!d.poItemId) continue;
        // Already received (or in a draft receipt) on this order line: the bill must come from that receipt.
        const po = await tx.purchaseOrderItem.findUnique({ where: { id: d.poItemId } });
        if (!po) continue;
        const drafts = await tx.purchaseReceiptItem.aggregate({
          _sum: { qty: true },
          where: { poItemId: d.poItemId, purchaseReceipt: { status: 'DRAFT' } },
        });
        const taken = Number(po.receivedQty) + Number(drafts._sum.qty ?? 0);
        const others = await directlyBilledQty(tx, 'purchase', d.poItemId);
        if (taken + others + d.qty > Number(po.qty) + 1e-9 && taken > 0)
          throw invalid(
            `${taken} of this order line was already received on a receipt. Make the bill from that receipt, so the goods are not counted twice`,
          );
      }
      await this.reserveBilledQty(tx, lines, Number(settings?.billQtyTolerancePercent ?? 0));
      if (lines.some((x) => !x.itcEligible && x.cgstAmount + x.sgstAmount + x.igstAmount > 0)) {
        warnings.push(
          'Input tax credit is blocked on some lines (s.17(5)): their GST is a cost, not credit',
        );
      }

      const subtotal = round2(lines.reduce((s, x) => s + x.amount, 0));
      const cgstAmount = round2(lines.reduce((s, x) => s + x.cgstAmount, 0));
      const sgstAmount = round2(lines.reduce((s, x) => s + x.sgstAmount, 0));
      const igstAmount = round2(lines.reduce((s, x) => s + x.igstAmount, 0));
      // Under reverse charge GST is the company's own liability: it is not added to what we owe the supplier.
      const totalAmount = payableToSupplier(subtotal, cgstAmount + sgstAmount + igstAmount, gst);

      const tds = decideTds({
        requested: dto.applyTds,
        supplierTdsCategoryId: sup.tdsCategoryId,
        supplierPan: sup.pan,
      });
      warnings.push(...tds.warnings);
      if (tds.apply && sup.tdsLowerCertNo) {
        warnings.push(
          ...lowerDeductionWarnings(
            {
              certNo: sup.tdsLowerCertNo,
              rate: sup.tdsLowerRate === null ? null : Number(sup.tdsLowerRate),
              validFrom: sup.tdsLowerValidFrom?.toISOString().slice(0, 10) ?? null,
              validTo: sup.tdsLowerValidTo?.toISOString().slice(0, 10) ?? null,
            },
            dto.postingDate,
          ),
        );
      }
      const applyTds = tds.apply;
      const tdsCategoryId = applyTds ? (dto.tdsCategoryId ?? sup.tdsCategoryId ?? null) : null;
      if (applyTds && !tdsCategoryId) {
        throw invalid('tdsCategoryId is required when applyTds is true');
      }

      const terms = dto.paymentTermsId ?? sup.paymentTermsId;
      if (terms) {
        const pt = await tx.paymentTermsTemplate.findUnique({ where: { id: terms } });
        const msme = pt ? msmePaymentWarning(sup.msmeType, pt.creditDays) : null;
        if (msme) warnings.push(msme);
      }

      await assertBooksOpen(tx, co.id, dto.postingDate, 'Purchase invoice');
      assertNotFuture(dto.postingDate, 'Purchase invoice');
      assertNotFuture(dto.billDate, 'Supplier bill');
      const code = await nextDocCode(tx, co.id, 'PINV');
      return tx.purchaseInvoice.create({
        data: {
          companyId: co.id,
          code,
          supplierId: dto.supplierId,
          purchaseOrderId: dto.purchaseOrderId ?? null,
          purchaseReceiptId: dto.purchaseReceiptId ?? null,
          warehouseId: direct.length ? (dto.warehouseId ?? null) : null,
          billNo: dto.billNo,
          billDate: new Date(dto.billDate),
          postingDate,
          paymentTermsId: dto.paymentTermsId ?? sup.paymentTermsId ?? null,
          applyTds,
          tdsCategoryId,
          tdsCategoryType: tdsCategoryId ? 'TDS_CATEGORY' : null,
          isReverseCharge: gst.reverseCharge,
          placeOfSupply: gst.placeOfSupply,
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
        include: PI_INCLUDE,
      });
    });

    const full = await this.prisma.purchaseInvoice.findUniqueOrThrow({
      where: { id: created.id },
      include: {
        supplier: true,
        paymentTerms: true,
        tdsCategory: true,
        items: { include: { item: true, uom: true } },
      },
    });
    if (
      full.supplier.erpName &&
      (!full.paymentTerms || full.paymentTerms.erpName) &&
      (!full.applyTds || !full.tdsCategory || full.tdsCategory.erpName) &&
      full.items.every((l) => l.item.erpName && l.uom.erpName)
    ) {
      try {
        const res = await this.engine.request<{
          erpName: string;
          subtotal: number;
          cgstAmount: number;
          sgstAmount: number;
          igstAmount: number;
          tdsAmount: number;
          totalAmount: number;
        }>(
          'PUT',
          `/purchase-invoices/${full.id}`,
          {
            correlationId: ctx.correlationId ?? full.id,
            tenantId: co.id,
            actingUserId: actorId,
          },
          {
            erpName: full.erpName,
            code: full.code,
            supplierErpName: full.supplier.erpName,
            billNo: full.billNo,
            billDate: full.billDate.toISOString().slice(0, 10),
            postingDate: full.postingDate.toISOString().slice(0, 10),
            paymentTerms: full.paymentTerms?.erpName ?? null,
            applyTds: full.applyTds,
            tdsCategory: full.tdsCategory?.erpName ?? null,
            isReverseCharge: full.isReverseCharge,
            placeOfSupply: full.placeOfSupply,
            cgstAmount: Number(full.cgstAmount),
            sgstAmount: Number(full.sgstAmount),
            igstAmount: Number(full.igstAmount),
            status: 'DRAFT',
            items: full.items.map((l) => ({
              itemCode: l.item.erpName!,
              uom: l.uom.erpName!,
              qty: Number(l.qty),
              rate: Number(l.rate),
              itcEligible: l.itcEligible,
            })),
          },
        );
        // Reverse charge: the GST is not owed to the supplier, so keep our own payable total.
        const total = full.isReverseCharge
          ? Number(full.totalAmount)
          : (res.totalAmount ?? Number(full.totalAmount));
        const tds = res.tdsAmount ?? 0;
        const synced = await this.prisma.purchaseInvoice.update({
          where: { id: full.id },
          data: {
            erpName: res.erpName,
            subtotal: res.subtotal ?? Number(full.subtotal),
            cgstAmount: res.cgstAmount ?? Number(full.cgstAmount),
            sgstAmount: res.sgstAmount ?? Number(full.sgstAmount),
            igstAmount: res.igstAmount ?? Number(full.igstAmount),
            tdsAmount: tds,
            totalAmount: total,
            outstandingAmount: Math.max(0, round2(total - tds)),
            syncStatus: 'SUCCESS',
            syncError: null,
          },
          include: PI_INCLUDE,
        });
        return { ...serPi(synced), warnings };
      } catch (e) {
        // No draft is kept without accounting's numbers: remove it and let the user try again.
        await this.releaseBilledQty(full.id);
        await this.prisma.purchaseInvoice.delete({ where: { id: full.id } });
        throw e;
      }
    }

    await this.releaseBilledQty(full.id);
    await this.prisma.purchaseInvoice.delete({ where: { id: full.id } });
    throw conflict(
      notInAccountingMessage(
        notInAccountingYet([
          { label: 'Supplier', name: full.supplier.name, erpName: full.supplier.erpName },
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
   * Deletes a purchase invoice draft: accounting's draft is removed first (if it has one), then ours is kept
   * with the status DELETED (number and history stay, hidden from lists) and its quantity is given back.
   */
  async deleteInvoice(actorId: string, id: string, ctx: RequestContext) {
    const co = await this.readyCompany();
    const doc = await this.prisma.purchaseInvoice.findUnique({ where: { id } });
    if (!doc) throw notFound('Purchase invoice');
    if (doc.status !== 'DRAFT')
      throw conflict('Only a draft can be deleted. Cancel a submitted invoice instead.');
    if (doc.erpName) {
      await this.engine.request(
        'POST',
        `/purchase-invoices/${id}/discard`,
        { correlationId: ctx.correlationId ?? id, tenantId: co.id, actingUserId: actorId },
        { erpName: doc.erpName },
      );
    }
    await this.releaseBilledQty(id);
    await this.prisma.purchaseInvoice.update({
      where: { id },
      data: { status: 'DELETED', deletedAt: new Date(), deletedById: actorId },
    });
    return { id, code: doc.code, status: 'DELETED' as const };
  }

  async submitInvoice(actorId: string, id: string, ctx: RequestContext) {
    const co = await this.readyCompany();
    const updated = await this.prisma.$transaction(async (tx) => {
      const inv = await tx.purchaseInvoice.findUnique({ where: { id }, include: { items: true } });
      if (!inv) throw notFound('Purchase invoice');
      if (inv.status !== 'DRAFT') throw conflict('Only DRAFT purchase invoices can be submitted');
      // the books may have been locked since the draft was saved
      await assertBooksOpen(tx, inv.companyId, inv.postingDate, 'Purchase invoice');
      if (inv.syncStatus !== 'SUCCESS') throw conflict(DRAFT_NOT_CONFIRMED);

      requireInAccounting(
        'Supplier',
        await tx.supplier.findUniqueOrThrow({ where: { id: inv.supplierId } }),
      );
      await tx.supplier.update({ where: { id: inv.supplierId }, data: { isUsed: true } });
      for (const l of inv.items) {
        await tx.item.update({ where: { id: l.itemId }, data: { isUsed: true } });
      }
      await this.putDirectGoodsIn(tx, inv);
      const advance =
        inv.applyTds && inv.tdsCategoryId && !inv.isOpening
          ? await setAdvancesOnBill(tx, { ...inv, tdsCategoryId: inv.tdsCategoryId })
          : 0;
      const res = await tx.purchaseInvoice.update({
        where: { id },
        data: {
          status: 'SUBMITTED',
          syncStatus: 'PENDING',
          syncError: null,
          ...(advance
            ? {
                paidAmount: { increment: advance },
                // the draft's TDS still counts the advance's part; put right when accounting answers
                outstandingAmount: Math.max(
                  0,
                  round2(Number(inv.totalAmount) - Number(inv.tdsAmount) - advance),
                ),
              }
            : {}),
        },
        include: PI_INCLUDE,
      });
      await this.enqueue(tx, co.id, PURCHASE_INVOICE_ENTITY, id, actorId, ctx);
      return res;
    });
    this.worker.nudge();
    this.logger.log(`PI_SUBMITTED id=${updated.id} code=${updated.code}`);
    return serPi(updated);
  }

  /** Submitted supplier documents made before stock moved on a direct document: goods lines with no prItemId and no stock entry. */
  async listBillsWithoutStock() {
    const rows = await this.prisma.purchaseInvoice.findMany({
      where: { status: 'SUBMITTED', items: { some: { prItemId: null } } },
      include: {
        items: { include: { item: { select: { itemCode: true, itemName: true, itemType: true } }, uom: { select: { name: true } } } },
        supplier: { select: { name: true } },
      },
      orderBy: { postingDate: 'desc' },
    });
    if (!rows.length) return [];
    const done = await this.prisma.stockLedgerEntry.findMany({
      where: { voucherType: 'PURCHASE_INVOICE', voucherId: { in: rows.map((r) => r.id) } },
      select: { voucherId: true },
    });
    const has = new Set(done.map((d) => d.voucherId));
    return rows
      .filter((r) => !has.has(r.id))
      .map((r) => ({
        id: r.id,
        code: r.code,
        postingDate: r.postingDate,
        party: r.supplier.name,
        lines: r.items
          .filter((l) => !l.prItemId && l.item.itemType === 'GOODS')
          .map((l) => ({ itemCode: l.item.itemCode, itemName: l.item.itemName, qty: Number(l.qty), uom: l.uom.name })),
      }))
      .filter((r) => r.lines.length > 0);
  }

  /** For an older document: records its goods in stock now, in the warehouse the owner picks. */
  async addStockToBill(id: string, warehouseId: string) {
    await this.prisma.$transaction(async (tx) => {
      const inv = await tx.purchaseInvoice.findUnique({ where: { id }, include: { items: true } });
      if (!inv) throw notFound('Purchase invoice');
      if (inv.status !== 'SUBMITTED') throw conflict('Only a submitted document can be added to stock');
      const done = await tx.stockLedgerEntry.count({ where: { voucherType: 'PURCHASE_INVOICE', voucherId: id } });
      if (done > 0) throw conflict('Its stock was already recorded');
      await requireInvoiceWarehouse(tx, warehouseId);
      const updated = await tx.purchaseInvoice.update({
        where: { id },
        data: { warehouseId },
        include: { items: true },
      });
      await this.putDirectGoodsIn(tx, updated);
    });
    return this.getInvoice(id);
  }

  /** A submitted bill puts the goods of its no-receipt lines into stock (once). */
  private async putDirectGoodsIn(
    tx: Tx,
    inv: Prisma.PurchaseInvoiceGetPayload<{ include: { items: true } }>,
  ) {
    const direct = await directStockLines(tx, inv.items, (x) => Boolean(x.prItemId));
    if (!direct.length) return;
    const wh = await requireInvoiceWarehouse(tx, inv.warehouseId);
    const settings = await tx.companySettings.findUnique({ where: { companyId: inv.companyId } });
    await postInvoiceStock(tx, {
      companyId: inv.companyId,
      voucherType: 'PURCHASE_INVOICE',
      voucherId: inv.id,
      warehouseId: wh.id,
      postingDate: inv.postingDate,
      direction: 1,
      lines: direct,
      negativeStockAllowed: Boolean(settings?.negativeStockAllowed),
    });
  }

  async retryInvoiceSync(id: string) {
    await this.getInvoice(id);
    await this.retry(PURCHASE_INVOICE_ENTITY, id);
    return this.getInvoice(id);
  }

  // ---- Debit Notes ----

  /** One page of this list (the full list above stays for pick-lists). */
  async listPageDebitNotes(q: DocPageQuery): Promise<DocPage<ReturnType<typeof serDn>>> {
    const { page, pageSize, skip, take } = pageWindow(q);
    const where = pageWhere<Prisma.DebitNoteWhereInput>(q, 'supplier');
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.debitNote.findMany({
        where,
        include: DN_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.debitNote.count({ where }),
    ]);
    return { docs: rows.map(serDn), total, page, pageSize };
  }

  async listDebitNotes() {
    const rows = await this.prisma.debitNote.findMany({
      where: { status: { not: 'DELETED' } },
      include: DN_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(serDn);
  }

  async getDebitNote(id: string) {
    const row = await this.prisma.debitNote.findUnique({ where: { id }, include: DN_INCLUDE });
    if (!row) throw notFound('Debit note');
    return serDn(row);
  }

  async createDebitNote(actorId: string, dto: CreateDebitNoteDto, ctx: RequestContext) {
    const co = await this.readyCompany();
    const created = await this.prisma.$transaction(async (tx) => {
      const pi = await tx.purchaseInvoice.findUnique({
        where: { id: dto.purchaseInvoiceId },
        include: { items: true },
      });
      if (!pi) throw notFound('Purchase invoice');
      if (pi.status !== 'SUBMITTED')
        throw conflict('Purchase invoice must be SUBMITTED before creating a debit note');
      assertNotBefore(
        dto.postingDate,
        pi.postingDate,
        `Debit note date ${dto.postingDate} is before the bill date ${pi.postingDate.toISOString().slice(0, 10)}`,
      );

      const rateOnly = dto.rateOnly === true;
      const lines = [];
      const takenBack = new Map<string, number>();
      for (const reqLine of dto.items) {
        const piItem = pi.items.find((x) => x.id === reqLine.piItemId);
        if (!piItem) throw notFound('Purchase invoice line');
        // Atomic increment first, then check: earlier notes (and drafts) count, concurrent saves cannot both pass.
        // A rate difference takes no quantity back: the 0 increment only locks the line.
        const after = await tx.purchaseInvoiceItem.update({
          where: { id: piItem.id },
          data: { debitedQty: { increment: rateOnly ? 0 : reqLine.qty } },
        });
        const problem = noteQtyProblem({
          requested: reqLine.qty,
          invoiced: Number(piItem.qty),
          alreadyNoted: rateOnly ? 0 : Number(after.debitedQty) - reqLine.qty,
          noun: 'Debit note',
        });
        if (problem) throw invalid(problem);
        if (rateOnly && !reqLine.rate) throw invalid('Enter the difference per unit on each line');
        if (rateOnly && reqLine.goodsBackQty)
          throw invalid('A rate difference moves no goods');
        const goodsBack = reqLine.goodsBackQty ?? 0;
        if (goodsBack > 0) {
          if (goodsBack > reqLine.qty)
            throw invalid('Goods sent back cannot be more than the quantity on the note');
          if (!piItem.prItemId) {
            // A direct bill (no receipt): the goods went into stock with the bill itself, so they leave the same way.
            await this.assertDirectGoodsCanGoBack(tx, pi, piItem.itemId);
          } else {
            const open =
              (await this.receiptLineOpenToReturn(tx, piItem.prItemId)) -
              (takenBack.get(piItem.prItemId) ?? 0);
            if (goodsBack > open)
              throw invalid(
                `Only ${Math.max(0, open)} of this receipt line can still go back (the rest was already returned or is on another draft)`,
              );
            takenBack.set(piItem.prItemId, (takenBack.get(piItem.prItemId) ?? 0) + goodsBack);
          }
        }
        const rate = rateOnly ? reqLine.rate! : Number(piItem.rate);
        const amount = round2(reqLine.qty * rate);
        const billed = Number(piItem.amount);
        const earlierRate = await tx.debitNoteItem.aggregate({
          _sum: { amount: true },
          where: {
            piItemId: piItem.id,
            debitNote: { rateOnly: true, status: { in: ['DRAFT', 'SUBMITTED'] } },
          },
        });
        const over = noteValueProblem({
          invoicedAmount: billed,
          rate: Number(piItem.rate),
          notedQty: Number(after.debitedQty),
          rateAmount:
            Number(earlierRate._sum.amount ?? 0) +
            lines
              .filter((l) => rateOnly && l.piItemId === piItem.id)
              .reduce((sum, l) => sum + l.amount, 0) +
            (rateOnly ? amount : 0),
        });
        if (over) throw invalid(over);
        // GST follows the money on a rate difference, and the quantity on a return
        const ratio = rateOnly
          ? billed > 0 ? amount / billed : 0
          : Number(piItem.qty) > 0 ? reqLine.qty / Number(piItem.qty) : 0;
        lines.push({
          goodsBackQty: goodsBack,
          piItemId: piItem.id,
          itemId: piItem.itemId,
          uomId: piItem.uomId,
          qty: reqLine.qty,
          rate,
          amount,
          gstRate: Number(piItem.gstRate),
          cgstAmount: round2(Number(piItem.cgstAmount) * ratio),
          sgstAmount: round2(Number(piItem.sgstAmount) * ratio),
          igstAmount: round2(Number(piItem.igstAmount) * ratio),
        });
      }
      const subtotal = round2(lines.reduce((s, x) => s + x.amount, 0));
      const cgstAmount = round2(lines.reduce((s, x) => s + x.cgstAmount, 0));
      const sgstAmount = round2(lines.reduce((s, x) => s + x.sgstAmount, 0));
      const igstAmount = round2(lines.reduce((s, x) => s + x.igstAmount, 0));
      // Reverse charge: GST was never owed to the supplier, so the note reduces only the taxable value.
      const totalAmount = pi.isReverseCharge
        ? subtotal
        : round2(subtotal + cgstAmount + sgstAmount + igstAmount);

      await assertBooksOpen(tx, co.id, dto.postingDate, 'Debit note');
      assertNotFuture(dto.postingDate, 'Debit note');
      const code = await nextDocCode(tx, co.id, 'DN');
      return tx.debitNote.create({
        data: {
          companyId: co.id,
          code,
          rateOnly,
          purchaseInvoiceId: pi.id,
          supplierId: pi.supplierId,
          postingDate: new Date(dto.postingDate),
          reason: dto.reason ?? null,
          isReverseCharge: pi.isReverseCharge,
          placeOfSupply: pi.placeOfSupply,
          subtotal,
          cgstAmount,
          sgstAmount,
          igstAmount,
          totalAmount,
          createdById: actorId,
          items: { create: lines },
        },
        include: DN_INCLUDE,
      });
    });

    const full = await this.prisma.debitNote.findUniqueOrThrow({
      where: { id: created.id },
      include: {
        supplier: true,
        purchaseInvoice: true,
        items: { include: { item: true, uom: true } },
      },
    });
    if (
      full.supplier.erpName &&
      full.purchaseInvoice.erpName &&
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
          `/debit-notes/${full.id}`,
          { correlationId: ctx.correlationId ?? full.id, tenantId: co.id, actingUserId: actorId },
          {
            erpName: full.erpName,
            code: full.code,
            returnAgainstErpName: full.purchaseInvoice.erpName,
            ...(full.rateOnly ? { rateOnly: true } : {}),
            supplierErpName: full.supplier.erpName,
            postingDate: full.postingDate.toISOString().slice(0, 10),
            reason: full.reason,
            isReverseCharge: full.isReverseCharge,
            placeOfSupply: full.placeOfSupply,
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
        const synced = await this.prisma.debitNote.update({
          where: { id: full.id },
          data: {
            erpName: res.erpName,
            subtotal: res.subtotal ?? Number(full.subtotal),
            cgstAmount: res.cgstAmount ?? Number(full.cgstAmount),
            sgstAmount: res.sgstAmount ?? Number(full.sgstAmount),
            igstAmount: res.igstAmount ?? Number(full.igstAmount),
            totalAmount: full.isReverseCharge
              ? Number(full.totalAmount)
              : (res.totalAmount ?? Number(full.totalAmount)),
            syncStatus: 'SUCCESS',
            syncError: null,
          },
          include: DN_INCLUDE,
        });
        return serDn(synced);
      } catch (e) {
        // No draft is kept without accounting's numbers: remove it and let the user try again.
        await this.releaseDebitedQty(full.id);
        await this.prisma.debitNote.delete({ where: { id: full.id } });
        throw e;
      }
    }

    await this.releaseDebitedQty(full.id);
    await this.prisma.debitNote.delete({ where: { id: full.id } });
    throw conflict(
      notInAccountingMessage(
        notInAccountingYet([
          { label: 'Supplier', name: full.supplier.name, erpName: full.supplier.erpName },
          {
            label: 'Invoice',
            name: full.purchaseInvoice.code,
            erpName: full.purchaseInvoice.erpName,
          },
          ...full.items.flatMap((l) => [
            { label: 'Item', name: l.item.itemCode, erpName: l.item.erpName },
            { label: 'Unit', name: l.uom.name, erpName: l.uom.erpName },
          ]),
        ]),
      ),
    );
  }

  /**
   * Deletes a debit note draft: accounting's draft is removed first (if it has one), then ours is kept
   * with the status DELETED (number and history stay, hidden from lists) and its quantity is given back.
   */
  async deleteDebitNote(actorId: string, id: string, ctx: RequestContext) {
    const co = await this.readyCompany();
    const doc = await this.prisma.debitNote.findUnique({ where: { id } });
    if (!doc) throw notFound('Debit note');
    if (doc.status !== 'DRAFT')
      throw conflict('Only a draft can be deleted. Cancel a submitted debit note instead.');
    if (doc.erpName) {
      await this.engine.request(
        'POST',
        `/debit-notes/${id}/discard`,
        { correlationId: ctx.correlationId ?? id, tenantId: co.id, actingUserId: actorId },
        { erpName: doc.erpName },
      );
    }
    await this.releaseDebitedQty(id);
    await this.prisma.debitNote.update({
      where: { id },
      data: { status: 'DELETED', deletedAt: new Date(), deletedById: actorId },
    });
    return { id, code: doc.code, status: 'DELETED' as const };
  }

  async submitDebitNote(actorId: string, id: string, ctx: RequestContext) {
    const co = await this.readyCompany();
    const updated = await this.prisma.$transaction(async (tx) => {
      const dn = await tx.debitNote.findUnique({ where: { id } });
      if (!dn) throw notFound('Debit note');
      if (dn.status !== 'DRAFT') throw conflict('Only DRAFT debit notes can be submitted');
      // the books may have been locked since the draft was saved
      await assertBooksOpen(tx, dn.companyId, dn.postingDate, 'Debit note');
      if (dn.syncStatus !== 'SUCCESS') throw conflict(DRAFT_NOT_CONFIRMED);

      const pi = await tx.purchaseInvoice.findUniqueOrThrow({
        where: { id: dn.purchaseInvoiceId },
      });
      const nextOutstanding = Math.max(
        0,
        round2(Number(pi.outstandingAmount) - Number(dn.totalAmount)),
      );
      await tx.purchaseInvoice.update({
        where: { id: pi.id },
        data: { outstandingAmount: nextOutstanding },
      });

      await this.takeGoodsOut(tx, dn);

      const res = await tx.debitNote.update({
        where: { id },
        data: { status: 'SUBMITTED', syncStatus: 'PENDING', syncError: null },
        include: DN_INCLUDE,
      });
      await this.enqueue(tx, co.id, DEBIT_NOTE_ENTITY, id, actorId, ctx);
      return res;
    });
    this.worker.nudge();
    return serDn(updated);
  }

  async retryDebitNoteSync(id: string) {
    await this.getDebitNote(id);
    await this.retry(DEBIT_NOTE_ENTITY, id);
    return this.getDebitNote(id);
  }

  // ---- Supplier Payments ----

  /** One page of this list (the full list above stays for pick-lists). */
  async listPagePayments(q: DocPageQuery): Promise<DocPage<ReturnType<typeof serPay>>> {
    const { page, pageSize, skip, take } = pageWindow(q);
    const where = pageWhere<Prisma.SupplierPaymentWhereInput>(q, 'supplier');
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.supplierPayment.findMany({
        where,
        include: PAY_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.supplierPayment.count({ where }),
    ]);
    return { docs: rows.map(serPay), total, page, pageSize };
  }

  async listPayments() {
    const rows = await this.prisma.supplierPayment.findMany({
      include: PAY_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(serPay);
  }

  async getPayment(id: string) {
    const row = await this.prisma.supplierPayment.findUnique({
      where: { id },
      include: PAY_INCLUDE,
    });
    if (!row) throw notFound('Supplier payment');
    return serPay(row);
  }

  async createPayment(actorId: string, dto: CreateSupplierPaymentDto) {
    const co = await this.readyCompany();
    const created = await this.prisma.$transaction(async (tx) => {
      const sup = await tx.supplier.findUnique({ where: { id: dto.supplierId } });
      if (!sup) throw notFound('Supplier');
      if (!sup.isActive) throw conflict(`Supplier "${sup.name}" is disabled`);
      requireInAccounting('Supplier', sup);

      // nothing changes hands when credit covers it all, so there is no bank or reference to ask for
      const uses = (dto.advanceUses ?? []).map((u) => ({
        advanceId: u.advanceId,
        billId: u.purchaseInvoiceId,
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
      // no bill can follow it; an old unpaid bill can still be paid
      if (advanceAmount > 0 && !dto.isOpening) refuseImport(sup);
      if (advanceAmount > 0 && (uses.length || dto.allocations.some((a) => a.allocatedAmount < 0))) {
        throw invalid('Use the credit or advance on its own bills first: it cannot add a new advance');
      }
      if (!advanceAmount && !dto.allocations.length && !uses.length) {
        throw invalid('Enter what this settles, or an advance amount');
      }

      if (dto.advanceTds) {
        // TDS comes out of the whole payment, so it cannot also settle bills (their TDS is on the bill)
        if (!advanceAmount || dto.allocations.length || uses.length || dto.isOpening) {
          throw invalid('TDS on an advance goes on a payment that is only an advance');
        }
        if (!sup.tdsCategoryId) {
          throw invalid(`${sup.name} has no TDS section: add it on the supplier first`);
        }
      }

      for (const a of dto.allocations) {
        const pi = await tx.purchaseInvoice.findUnique({ where: { id: a.purchaseInvoiceId } });
        if (!pi) throw notFound('Purchase invoice');
        if (pi.supplierId !== dto.supplierId)
          throw invalid('Invoice belongs to a different supplier');
        if (pi.status !== 'SUBMITTED') throw conflict(`Invoice ${pi.code} is not SUBMITTED`);
        assertNotBefore(
          dto.postingDate,
          pi.postingDate,
          `Payment date ${dto.postingDate} is before the date of ${pi.code} (${pi.postingDate.toISOString().slice(0, 10)})`,
        );
        // a minus line takes back credit the supplier holds on that bill
        const off = writeOff(a);
        if (a.allocatedAmount <= 0 && !(a.allocatedAmount === 0 && off > 0)) {
          if (!a.allocatedAmount) throw invalid(`Enter an amount against ${pi.code}`);
          if (off) throw invalid(`No kasar or discount can be taken on credit used from ${pi.code}`);
          const credit = await this.creditOn(tx, pi);
          if (round2(-a.allocatedAmount) > credit)
            throw invalid(`${pi.code} does not have that much credit (${credit} available)`);
          continue;
        }
        if (round2(a.allocatedAmount + off) > Number(pi.outstandingAmount)) {
          throw invalid(
            `Amount plus kasar and discount exceeds outstanding (${pi.outstandingAmount}) on ${pi.code}`,
          );
        }
      }

      const off = writeOffTotals(dto.allocations);
      if (writeOff(off) > 0 && dto.amount === 0 && dto.allocations.some((a) => a.allocatedAmount !== 0))
        throw invalid('Kasar and discount cannot go on a payment that only uses credit');

      await checkAdvanceUses(tx, 'purchase', {
        partyId: dto.supplierId,
        postingDate: dto.postingDate,
        uses,
        settledByMoney: new Map(
          dto.allocations.map((a) => [a.purchaseInvoiceId, a.allocatedAmount + writeOff(a)]),
        ),
      });

      await assertBooksOpen(tx, co.id, dto.postingDate, 'Supplier payment');
      assertNotFuture(dto.postingDate, 'Supplier payment');
      const code = await nextDocCode(tx, co.id, 'PAY');
      return tx.supplierPayment.create({
        data: {
          companyId: co.id,
          code,
          supplierId: dto.supplierId,
          postingDate: new Date(dto.postingDate),
          modeOfPayment: dto.modeOfPayment,
          bankAccountId: dto.amount > 0 && !dto.isOpening ? (dto.bankAccountId ?? null) : null,
          advanceAmount,
          tdsCategoryId: dto.advanceTds ? sup.tdsCategoryId : null,
          isOpening: dto.isOpening ?? false,
          advanceUses: {
            create: uses.map((u) => ({
              advanceId: u.advanceId,
              purchaseInvoiceId: u.billId,
              amount: u.amount,
            })),
          },
          amount: dto.amount,
          ...off,
          referenceNo: dto.referenceNo ?? null,
          referenceDate: dto.referenceDate ? new Date(dto.referenceDate) : null,
          notes: dto.notes ?? null,
          createdById: actorId,
          allocations: { create: dto.allocations },
        },
        include: PAY_INCLUDE,
      });
    });
    return serPay(created);
  }

  async submitPayment(actorId: string, id: string, ctx: RequestContext) {
    const co = await this.readyCompany();
    const updated = await this.prisma.$transaction(async (tx) => {
      const pay = await tx.supplierPayment.findUnique({
        where: { id },
        include: { allocations: true },
      });
      if (!pay) throw notFound('Supplier payment');
      if (pay.status !== 'DRAFT') throw conflict('Only DRAFT payments can be submitted');
      // the books may have been locked since the draft was saved
      await assertBooksOpen(tx, pay.companyId, pay.postingDate, 'Supplier payment');
      requireInAccounting(
        'Supplier',
        await tx.supplier.findUniqueOrThrow({ where: { id: pay.supplierId } }),
      );

      for (const a of pay.allocations) {
        const settled = round2(Number(a.allocatedAmount) + writeOff(a));
        // Atomic decrement first, then check: two payments submitted at once cannot both pass.
        const pi = await tx.purchaseInvoice.update({
          where: { id: a.purchaseInvoiceId },
          // credit used lowers "paid" on the document holding it; nothing was due there
          data: {
            paidAmount: { increment: settled },
            ...(settled > 0 ? { outstandingAmount: { decrement: settled } } : {}),
          },
        });
        if (settled < 0 && (await this.creditOn(tx, pi, true)) < 0) {
          throw conflict(`${pi.code} no longer has that much credit`);
        }
        if (settled > 0 && Number(pi.outstandingAmount) < 0) {
          throw conflict(`Allocated amount exceeds remaining outstanding on ${pi.code}`);
        }
      }

      await applyAdvanceUses(tx, 'purchase', id);

      const res = await tx.supplierPayment.update({
        where: { id },
        data: { status: 'SUBMITTED', syncStatus: 'PENDING', syncError: null },
        include: PAY_INCLUDE,
      });
      await this.enqueue(tx, co.id, SUPPLIER_PAYMENT_ENTITY, id, actorId, ctx);
      return res;
    });
    this.worker.nudge();
    return serPay(updated);
  }

  /**
   * Corrects how a payment was made (mode, bank account, reference) after accounting refused it, then
   * sends it again. Only a submitted one whose sending failed; the amount and what it settles stay.
   */
  async fixPaymentDetails(id: string, dto: FixPaymentDetailsDto) {
    const pay = await this.prisma.supplierPayment.findUnique({ where: { id } });
    if (!pay) throw notFound('Supplier payment');
    if (pay.status !== 'SUBMITTED' || !['FAILED', 'RETRY_REQUIRED'].includes(pay.syncStatus))
      throw conflict('Only a submitted payment that accounting did not accept can be corrected here');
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
    await this.prisma.supplierPayment.update({
      where: { id },
      data: {
        modeOfPayment: dto.modeOfPayment,
        bankAccountId: dto.modeOfPayment === 'Cash' ? null : dto.bankAccountId,
        referenceNo: dto.referenceNo?.trim() || null,
        referenceDate: dto.referenceDate ? new Date(dto.referenceDate) : null,
      },
    });
    await this.retry(SUPPLIER_PAYMENT_ENTITY, id);
    return this.getPayment(id);
  }

  async retryPaymentSync(id: string) {
    await this.getPayment(id);
    await this.retry(SUPPLIER_PAYMENT_ENTITY, id);
    return this.getPayment(id);
  }

  // ---- Helpers ----

  /**
   * Counts each bill line against its receipt line (or its PO line when there is no receipt) and
   * rejects a bill that would exceed what was received / ordered (plus the company tolerance).
   * The increment is atomic, so two bills saved at once cannot both slip under the limit.
   */
  private async reserveBilledQty(
    tx: Prisma.TransactionClient,
    lines: { prItemId: string | null; poItemId: string | null; itemId: string; qty: number }[],
    tolerancePercent: number,
  ) {
    for (const l of lines) {
      if (l.prItemId) {
        const row = await tx.purchaseReceiptItem.findUnique({ where: { id: l.prItemId } });
        if (!row) throw notFound('Purchase receipt line');
        if (row.itemId !== l.itemId)
          throw invalid('Bill line item differs from the receipt line item');
        const after = await tx.purchaseReceiptItem.update({
          where: { id: l.prItemId },
          data: { billedQty: { increment: l.qty } },
        });
        const problem = billQtyProblem({
          requested: l.qty,
          // Billed against what was received: the supplier bills what it shipped, and goods sent back
          // are settled by a debit note, so returned qty is not taken off here.
          available: Number(row.qty),
          alreadyBilled: Number(after.billedQty) - l.qty,
          tolerancePercent,
          basis: 'received',
        });
        if (problem) throw invalid(problem);
        // The order line it came from counts it too, so the order cannot be billed for it again.
        l.poItemId = l.poItemId ?? row.poItemId;
      }
      if (l.poItemId) {
        const row = await tx.purchaseOrderItem.findUnique({ where: { id: l.poItemId } });
        if (!row) throw notFound('Purchase order line');
        if (row.itemId !== l.itemId)
          throw invalid('Bill line item differs from the order line item');
        const after = await tx.purchaseOrderItem.update({
          where: { id: l.poItemId },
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


  /**
   * Takes a bill line's quantity back from the receipt line and from the order line it also counted against
   * (never below zero).
   */
  private async giveBackBilledQty(
    db: Prisma.TransactionClient,
    l: { prItemId: string | null; poItemId: string | null; qty: Prisma.Decimal | number },
  ) {
    let orderLine = l.poItemId;
    const back = (billed: Prisma.Decimal) =>
      Math.max(0, Math.round((Number(billed) - Number(l.qty)) * 1000) / 1000);
    if (l.prItemId) {
      const row = await db.purchaseReceiptItem.findUnique({ where: { id: l.prItemId } });
      if (row) {
        await db.purchaseReceiptItem.update({
          where: { id: row.id },
          data: { billedQty: back(row.billedQty) },
        });
        orderLine = orderLine ?? row.poItemId;
      }
    }
    if (orderLine) {
      const row = await db.purchaseOrderItem.findUnique({ where: { id: orderLine } });
      if (row) {
        await db.purchaseOrderItem.update({ where: { id: row.id }, data: { billedQty: back(row.billedQty) } });
      }
    }
  }

  /** Gives the quantity back when a bill is removed (the accounting engine refused it). */
  private async releaseBilledQty(invoiceId: string) {
    const items = await this.prisma.purchaseInvoiceItem.findMany({
      where: { purchaseInvoiceId: invoiceId },
    });
    for (const l of items) await this.giveBackBilledQty(this.prisma, l);
  }

  /** Gives the quantity back when a debit note is removed (the accounting engine refused it). */
  /** A direct bill's goods can go back only if the bill really put them into stock (a warehouse and a stock entry). */
  private async assertDirectGoodsCanGoBack(
    tx: Tx,
    pi: { id: string; warehouseId: string | null },
    itemId: string,
  ) {
    const item = await tx.item.findUniqueOrThrow({ where: { id: itemId } });
    if (item.itemType !== 'GOODS') throw invalid('Only goods can go back, not a service');
    const put = pi.warehouseId
      ? await tx.stockLedgerEntry.count({
          where: { voucherType: 'PURCHASE_INVOICE', voucherId: pi.id, isReversal: false },
        })
      : 0;
    if (!put)
      throw invalid(
        'This bill never put its goods into stock, so none can go back. Add its stock first (Inventory, older documents)',
      );
  }

  /** What can still go back on a receipt line: received, less returned, less other drafts (returns and notes). */
  private async receiptLineOpenToReturn(tx: Tx, prItemId: string): Promise<number> {
    const row = await tx.purchaseReceiptItem.findUniqueOrThrow({ where: { id: prItemId } });
    const draftReturns = await tx.purchaseReturnItem.aggregate({
      _sum: { qty: true },
      where: { prItemId, purchaseReturn: { status: 'DRAFT' } },
    });
    const draftNotes = await tx.debitNoteItem.aggregate({
      _sum: { goodsBackQty: true },
      where: { piItem: { prItemId }, debitNote: { status: 'DRAFT' } },
    });
    return (
      Number(row.qty) -
      Number(row.returnedQty) -
      Number(draftReturns._sum.qty ?? 0) -
      Number(draftNotes._sum.goodsBackQty ?? 0)
    );
  }

  /** Submitting a debit note: the goods that went back leave stock and count as returned on the receipt line. */
  private async takeGoodsOut(tx: Tx, dn: { id: string; companyId: string; postingDate: Date }) {
    const lines = await tx.debitNoteItem.findMany({
      where: { debitNoteId: dn.id, goodsBackQty: { gt: 0 } },
      include: {
        piItem: { include: { prItem: { include: { purchaseReceipt: true } }, purchaseInvoice: true } },
      },
    });
    if (lines.length === 0) return;
    const settings = await tx.companySettings.findUnique({ where: { companyId: dn.companyId } });
    const lotOf = (l: (typeof lines)[number]) => l.piItem.prItem?.lotNumber ?? l.piItem.lotNumber;
    for (const l of lines) {
      const prItem = l.piItem.prItem;
      // A direct bill (no receipt) put its goods into the bill's own warehouse, so they leave from there.
      const warehouseId = prItem
        ? prItem.purchaseReceipt.warehouseId
        : l.piItem.purchaseInvoice.warehouseId;
      if (!warehouseId) throw conflict('This bill has no warehouse recorded, so its goods cannot be sent back');
      await lockStock(tx, dn.companyId, l.itemId, warehouseId);
      if (prItem) {
        const after = await tx.purchaseReceiptItem.update({
          where: { id: prItem.id },
          data: { returnedQty: { increment: l.goodsBackQty } },
        });
        if (Number(after.returnedQty) > Number(after.qty)) {
          throw conflict('More goods are sent back than were received on that receipt line');
        }
      }
      const stock = await tx.stockLedgerEntry.aggregate({
        where: {
          companyId: dn.companyId,
          itemId: l.itemId,
          warehouseId,
          uomId: l.uomId,
          ...(lotOf(l) ? { lotNumber: lotOf(l) as string } : {}),
        },
        _sum: { qtyDelta: true },
      });
      const avail = Number(stock._sum.qtyDelta ?? 0);
      if (Number(l.goodsBackQty) > avail && !settings?.negativeStockAllowed) {
        throw conflict(
          `Not enough stock to send back (in stock: ${avail}, sending back: ${Number(l.goodsBackQty)})`,
        );
      }
      await tx.stockLedgerEntry.create({
        data: {
          companyId: dn.companyId,
          itemId: l.itemId,
          warehouseId,
          uomId: l.uomId,
          lotNumber: lotOf(l) ?? '',
          voucherType: 'DEBIT_NOTE',
          voucherId: dn.id,
          qtyDelta: -Number(l.goodsBackQty),
          rate: l.rate,
          postingDate: dn.postingDate,
        },
      });
    }
  }

  /** Cancelling a submitted debit note: the goods that went back return to stock. */
  private async putGoodsBack(tx: Tx, note: { id: string; companyId: string; items: { piItemId: string; goodsBackQty: Prisma.Decimal }[] }) {
    const back = note.items.filter((l) => Number(l.goodsBackQty) > 0);
    if (back.length === 0) return;
    const settings = await tx.companySettings.findUnique({ where: { companyId: note.companyId } });
    await reverseStock(tx, 'DEBIT_NOTE', note.id, Boolean(settings?.negativeStockAllowed));
    for (const l of back) {
      const piItem = await tx.purchaseInvoiceItem.findUniqueOrThrow({ where: { id: l.piItemId } });
      if (piItem.prItemId) {
        await tx.purchaseReceiptItem.update({
          where: { id: piItem.prItemId },
          data: { returnedQty: { decrement: l.goodsBackQty } },
        });
      }
    }
  }

  private async releaseDebitedQty(debitNoteId: string) {
    const items = await this.prisma.debitNoteItem.findMany({
      where: { debitNoteId, debitNote: { rateOnly: false } },
    });
    for (const l of items) {
      await this.prisma.purchaseInvoiceItem.update({
        where: { id: l.piItemId },
        data: { debitedQty: { decrement: l.qty } },
      });
    }
  }

  // ---- Cancel (ADR-010: cancel and correction rule) ----

  /**
   * Cancels an invoice directly. Allowed only on the day it was made, with no payment, no note and
   * the books open; otherwise correct it with a debit note (and a new invoice if needed).
   */
  async cancelInvoice(actorId: string, id: string, reason: string, ctx: RequestContext) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const inv = await tx.purchaseInvoice.findUnique({ where: { id }, include: { items: true } });
      if (!inv) throw notFound('Purchase invoice');
      if (inv.status === 'CANCELLED') throw conflict('Purchase invoice is already cancelled');
      if (inv.status === 'SUBMITTED') {
        await assertBooksOpen(tx, inv.companyId, inv.postingDate, 'Purchase invoice');
        const notes = await tx.debitNote.count({
          where: { purchaseInvoiceId: id, status: { notIn: ['CANCELLED', 'DELETED'] } },
        });
        // an advance set on the bill by itself is not a payment made against it: it is released here
        const advance = await releaseBillAdvances(tx, id);
        if (advance) {
          await tx.purchaseInvoice.update({
            where: { id },
            data: { paidAmount: { decrement: advance } },
          });
        }
        const problem = directInvoiceCancelProblem({
          // an opening bill can have no credit or debit note, so a wrong one is cancelled on any day
          createdAt: inv.isOpening ? new Date() : inv.createdAt,
          now: new Date(),
          hasPayment: round2(Number(inv.paidAmount) - advance) > 0,
          hasNotes: notes > 0,
          noteName: 'debit note',
        });
        if (problem) throw conflict(problem);
      } else {
        const notes = await tx.debitNote.count({
          where: { purchaseInvoiceId: id, status: { notIn: ['CANCELLED', 'DELETED'] } },
        });
        if (notes > 0) throw conflict('Cancel its debit notes first');
      }
      // Give the quantity back to the receipt/delivery (or order) lines it was billed against.
      for (const l of inv.items) await this.giveBackBilledQty(tx, l);
      if (inv.status === 'SUBMITTED') {
        // Goods this bill put into stock leave again (refused if they were already sold or sent back).
        const settings = await tx.companySettings.findUnique({ where: { companyId: inv.companyId } });
        await reverseStock(tx, 'PURCHASE_INVOICE', inv.id, Boolean(settings?.negativeStockAllowed));
      }
      const res = await tx.purchaseInvoice.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          outstandingAmount: 0,
          cancelledAt: new Date(),
          cancelledById: actorId,
          cancelReason: reason,
          ...(inv.status === 'SUBMITTED' ? { syncStatus: 'PENDING', syncError: null } : {}),
        },
        include: PI_INCLUDE,
      });
      if (inv.status === 'SUBMITTED') {
        const co = await tx.company.findUniqueOrThrow({ where: { id: inv.companyId } });
        await this.enqueue(tx, co.id, PURCHASE_INVOICE_ENTITY, id, actorId, ctx);
      }
      return res;
    });
    this.worker.nudge();
    return serPi(updated);
  }

  /** Cancels a debit note: the invoice balance and the note quantity come back. Blocked in a locked period. */
  async cancelNote(actorId: string, id: string, reason: string, ctx: RequestContext) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const note = await tx.debitNote.findUnique({ where: { id }, include: { items: true } });
      if (!note) throw notFound('Debit note');
      if (note.status === 'CANCELLED') throw conflict('Debit note is already cancelled');
      if (note.status === 'SUBMITTED') {
        await assertBooksOpen(tx, note.companyId, note.postingDate, 'Debit note');
        // accounting ties the entry that used the credit to this note, so that one goes first
        const used = await tx.supplierPaymentAllocation.findFirst({
          where: {
            purchaseInvoiceId: note.purchaseInvoiceId,
            allocatedAmount: { lt: 0 },
            supplierPayment: { status: 'SUBMITTED' },
          },
          select: { supplierPayment: { select: { code: true } } },
        });
        if (used) {
          throw conflict(`Its credit was used in ${used.supplierPayment.code}: cancel that payment first`);
        }
        const inv = await tx.purchaseInvoice.findUniqueOrThrow({
          where: { id: note.purchaseInvoiceId },
        });
        const others = await tx.debitNote.aggregate({
          where: { purchaseInvoiceId: inv.id, status: 'SUBMITTED', id: { not: id } },
          _sum: { totalAmount: true },
        });
        const cap = Math.max(
          0,
          round2(
            Number(inv.totalAmount) -
              Number(inv.tdsAmount) -
              Number(inv.paidAmount) -
              Number(others._sum.totalAmount ?? 0),
          ),
        );
        const restored = Math.min(
          round2(Number(inv.outstandingAmount) + Number(note.totalAmount)),
          cap,
        );
        await tx.purchaseInvoice.update({
          where: { id: inv.id },
          data: { outstandingAmount: restored },
        });
      }
      if (note.status === 'SUBMITTED') await this.putGoodsBack(tx, note);
      for (const l of note.rateOnly ? [] : note.items) {
        await tx.purchaseInvoiceItem.update({
          where: { id: l.piItemId },
          data: { debitedQty: { decrement: l.qty } },
        });
      }
      const res = await tx.debitNote.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelledById: actorId,
          cancelReason: reason,
          ...(note.status === 'SUBMITTED' ? { syncStatus: 'PENDING', syncError: null } : {}),
        },
        include: DN_INCLUDE,
      });
      if (note.status === 'SUBMITTED') {
        const co = await tx.company.findUniqueOrThrow({ where: { id: note.companyId } });
        await this.enqueue(tx, co.id, DEBIT_NOTE_ENTITY, id, actorId, ctx);
      }
      return res;
    });
    this.worker.nudge();
    return serDn(updated);
  }

  /** Cancels a supplier payment: the invoices it settled become unpaid again. */
  async cancelPayment(actorId: string, id: string, reason: string, ctx: RequestContext) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const pay = await tx.supplierPayment.findUnique({
        where: { id },
        include: { allocations: true },
      });
      if (!pay) throw notFound('Supplier payment');
      if (pay.status === 'CANCELLED') throw conflict('Supplier payment is already cancelled');
      if (pay.status === 'SUBMITTED') {
        if (Number(pay.advanceUsed) > 0) {
          throw conflict('Its advance has been set against bills: cancel those bills or payments first');
        }
        await undoAdvanceUses(tx, 'purchase', id);
        await assertBooksOpen(tx, pay.companyId, pay.postingDate, 'Supplier payment');
        if (Number(pay.tdsAmount) > 0 && tdsDepositWindowPassed(pay.postingDate, new Date())) {
          throw conflict(
            'Cannot cancel: TDS on this advance was due to the government by the 7th of the following month and may already be deposited. Ask your CA before reversing it',
          );
        }
        // TDS cut from this supplier's bills is due to the government by the 7th of the next month.
        // The app does not record deposits, so once that date has passed we assume it was deposited.
        const invs = await tx.purchaseInvoice.findMany({
          where: {
            id: { in: pay.allocations.map((a) => a.purchaseInvoiceId) },
            tdsAmount: { gt: 0 },
          },
        });
        const now = new Date();
        const late = invs.find((i) => tdsDepositWindowPassed(i.postingDate, now));
        if (late) {
          throw conflict(
            `Cannot cancel: TDS on ${late.code} was due to the government by the 7th of the following month and may already be deposited. Ask your CA before reversing it`,
          );
        }
        for (const a of pay.allocations) {
          const settled = round2(Number(a.allocatedAmount) + writeOff(a));
          await tx.purchaseInvoice.update({
            where: { id: a.purchaseInvoiceId },
            data: {
              paidAmount: { decrement: settled },
              ...(settled > 0 ? { outstandingAmount: { increment: settled } } : {}),
            },
          });
        }
      }
      const res = await tx.supplierPayment.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelledById: actorId,
          cancelReason: reason,
          ...(pay.status === 'SUBMITTED' ? { syncStatus: 'PENDING', syncError: null } : {}),
        },
        include: PAY_INCLUDE,
      });
      if (pay.status === 'SUBMITTED') {
        const co = await tx.company.findUniqueOrThrow({ where: { id: pay.companyId } });
        await this.enqueue(tx, co.id, SUPPLIER_PAYMENT_ENTITY, id, actorId, ctx);
      }
      return res;
    });
    this.worker.nudge();
    return serPay(updated);
  }

  /**
   * Credit the party holds on a bill: what was paid plus notes, beyond what was payable.
   * `signed` keeps a shortfall as a minus figure, to catch credit used twice.
   */
  private async creditOn(
    tx: Prisma.TransactionClient,
    doc: { id: string; paidAmount: Prisma.Decimal; totalAmount: Prisma.Decimal; tdsAmount: Prisma.Decimal },
    signed = false,
  ) {
    const notes = await tx.debitNote.aggregate({
      where: { purchaseInvoiceId: doc.id, status: 'SUBMITTED', syncStatus: 'SUCCESS' },
      _sum: { totalAmount: true },
    });
    const credit = round2(
      Number(doc.paidAmount) + Number(notes._sum.totalAmount ?? 0) - (Number(doc.totalAmount) - Number(doc.tdsAmount)),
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
      operation: PURCHASE_UPSERT,
      payload: {},
      createdById: actorId,
      correlationId: ctx.correlationId,
      // e.g. a cancel after accounting refused the document
      replaceFailed: true,
    });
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

function serPi<
  T extends {
    subtotal: Prisma.Decimal;
    cgstAmount: Prisma.Decimal;
    sgstAmount: Prisma.Decimal;
    igstAmount: Prisma.Decimal;
    tdsAmount: Prisma.Decimal;
    totalAmount: Prisma.Decimal;
    paidAmount: Prisma.Decimal;
    outstandingAmount: Prisma.Decimal;
    status: string;
    debitNotes?: { totalAmount: Prisma.Decimal }[];
  },
>(d: T) {
  const { debitNotes, ...rest } = d;
  const credit = round2(
    Number(d.paidAmount) +
      (debitNotes ?? []).reduce((sum, n) => sum + Number(n.totalAmount), 0) -
      (Number(d.totalAmount) - Number(d.tdsAmount)),
  );
  return {
    ...rest,
    subtotal: Number(d.subtotal),
    cgstAmount: Number(d.cgstAmount),
    sgstAmount: Number(d.sgstAmount),
    igstAmount: Number(d.igstAmount),
    tdsAmount: Number(d.tdsAmount),
    totalAmount: Number(d.totalAmount),
    paidAmount: Number(d.paidAmount),
    outstandingAmount: Number(d.outstandingAmount),
    // only a submitted bill can hold credit
    creditAmount: d.status === 'SUBMITTED' ? Math.max(0, credit) : 0,
  };
}

function serDn<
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
    ...noteExcess(d, 'purchaseInvoice'),
  };
}

function serPay<
  T extends {
    amount: Prisma.Decimal;
    kasarAmount: Prisma.Decimal;
    discountAmount: Prisma.Decimal;
    tdsAmount: Prisma.Decimal;
    advanceAmount: Prisma.Decimal;
    advanceUsed: Prisma.Decimal;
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
