import { requireLots } from '../common/lot-check.js';
import { refuseImport, requireInAccounting, requireItemInAccounting } from '../common/party/party-ready.js';
import { reverseStock } from '../common/stock-reversal.js';
import { assertNotBefore, assertNotFuture } from '../common/date-order.js';
import { pageWhere, pageWindow, type DocPage, type DocPageQuery } from '../common/doc-page.js';
import { lockStock } from '../common/stock-lock.js';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { assertBooksOpen } from '../common/books-lock.js';
import { nextDocCode } from '../common/doc-number.js';
import { Prisma, type Company } from '../generated/prisma/client.js';
import type { PurchaseOrderStatus } from '../generated/prisma/enums.js';
import { alreadyCountedMessage, directlyBilledQty } from '../common/invoice-stock.js';
import { receiptQtyProblem } from '../common/tax/receipt-quantity.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreatePurchaseOrderDto,
  CreatePurchaseReceiptDto,
  CreatePurchaseReturnDto,
  PurchaseOrderListQuery,
  PurchaseReceiptListQuery,
  StockBalanceQuery,
  StockLedgerQuery,
} from './dto/purchase.dto.js';
import { selectedCompany } from '../common/company-context.js';

type Tx = Prisma.TransactionClient;

const PO_INCLUDE = {
  supplier: { select: { id: true, code: true, name: true } },
  paymentTerms: { select: { id: true, name: true } },
  items: {
    include: {
      item: { select: { id: true, itemCode: true, itemName: true } },
      uom: { select: { id: true, name: true } },
    },
  },
};

const PR_INCLUDE = {
  supplier: { select: { id: true, code: true, name: true } },
  warehouse: { select: { id: true, name: true } },
  items: {
    include: {
      item: { select: { id: true, itemCode: true, itemName: true, trackLots: true } },
      uom: { select: { id: true, name: true } },
    },
  },
};

const PRET_INCLUDE = {
  supplier: { select: { id: true, code: true, name: true } },
  purchaseReceipt: { select: { id: true, code: true } },
  items: {
    include: {
      item: { select: { id: true, itemCode: true, itemName: true } },
      uom: { select: { id: true, name: true } },
    },
  },
};

@Injectable()
export class PurchaseDocsService {
  constructor(private readonly prisma: PrismaService) {}

  // ---- Purchase Orders ----

  /**
   * Order lines do not store what was sent back (the receipt / delivery line does). Add it to each line so
   * the screen can tell "all billed" from "some still to bill" when part of the order went back.
   */
  private async withReturned<T extends { items: { id: string }[] }>(
    orders: T[],
  ): Promise<(T & { items: { id: string; returnedQty: number }[] })[]> {
    const ids = orders.flatMap((o) => o.items.map((l) => l.id));
    const sums = ids.length
      ? await this.prisma.purchaseReceiptItem.groupBy({
          by: ['poItemId'],
          where: { poItemId: { in: ids }, purchaseReceipt: { status: 'SUBMITTED' } },
          _sum: { returnedQty: true },
        })
      : [];
    const byLine = new Map(sums.map((r) => [r.poItemId as string, Number(r._sum.returnedQty ?? 0)]));
    // Goods a bill / invoice made straight from the order already moved in stock: no receipt / delivery is needed for them.
    const direct = ids.length
      ? await this.prisma.purchaseInvoiceItem.groupBy({
          by: ['poItemId'],
          where: {
            poItemId: { in: ids },
            prItemId: null,
            item: { itemType: 'GOODS' },
            purchaseInvoice: { status: { notIn: ['CANCELLED', 'DELETED'] } },
          },
          _sum: { qty: true },
        })
      : [];
    const directBy = new Map(direct.map((r) => [r.poItemId as string, Number(r._sum.qty ?? 0)]));
    return orders.map((o) => ({
      ...o,
      items: o.items.map((l) => ({
        ...l,
        returnedQty: byLine.get(l.id) ?? 0,
        directBilledQty: directBy.get(l.id) ?? 0,
      })),
    })) as never;
  }

  /** One page of this list (the full list above stays for pick-lists). */
  async listPageOrders(q: DocPageQuery): Promise<DocPage<ReturnType<typeof serDoc>>> {
    const { page, pageSize, skip, take } = pageWindow(q);
    const where = pageWhere<Prisma.PurchaseOrderWhereInput>(q, 'supplier', { kind: 'purchaseOrder' });
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.findMany({
        where,
        include: PO_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);
    return { docs: (await this.withReturned(rows)).map(serDoc), total, page, pageSize };
  }

  async listOrders(q: PurchaseOrderListQuery = {}) {
    const rows = await this.prisma.purchaseOrder.findMany({
      where: {
        NOT: { status: 'DELETED' },
        ...(q.supplierId || q.partyId ? { supplierId: (q.supplierId ?? q.partyId)! } : {}),
        ...(q.status ? { status: q.status as PurchaseOrderStatus } : {}),
        ...(q.open
          ? { status: { in: ['SUBMITTED', 'PARTIALLY_RECEIVED'] as PurchaseOrderStatus[] } }
          : {}),
      },
      include: PO_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return (await this.withReturned(rows)).map(serDoc);
  }

  async getOrder(id: string) {
    const row = await this.prisma.purchaseOrder.findUnique({ where: { id }, include: PO_INCLUDE });
    if (!row) throw notFound('Purchase order');
    return serDoc((await this.withReturned([row]))[0]);
  }

  async createOrder(actorId: string, dto: CreatePurchaseOrderDto, editId?: string) {
    const co = await this.readyCompany();
    const created = await this.prisma.$transaction(async (tx) => {
      if (editId) {
        // Editing a draft: take its old lines away first, so the checks below do not count them twice.
        const cur = await tx.purchaseOrder.findUnique({ where: { id: editId } });
        if (!cur) throw notFound('Purchase order');
        if (cur.status !== 'DRAFT') throw conflict('Only a draft can be edited');
        await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: editId } });
      }
      await this.requireActiveSupplier(tx, dto.supplierId);
      const lines = await this.buildLines(tx, dto.items);
      const totalAmount = lines.reduce((s, l) => s + l.amount, 0);
      await assertBooksOpen(tx, co.id, dto.orderDate, 'Purchase order');
      assertNotFuture(dto.orderDate, 'Purchase order');
      const code = editId
        ? (await tx.purchaseOrder.findUniqueOrThrow({ where: { id: editId } })).code
        : await nextDocCode(tx, co.id, 'PO');
      const args = {
        data: {
          companyId: co.id,
          code,
          supplierId: dto.supplierId,
          orderDate: new Date(dto.orderDate),
          expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : null,
          paymentTermsId: dto.paymentTermsId ?? null,
          totalAmount,
          notes: dto.notes ?? null,
          ...(editId ? {} : { createdById: actorId }),
          items: { create: lines },
        },
        include: PO_INCLUDE,
      };
      return editId
        ? tx.purchaseOrder.update({ where: { id: editId }, ...args })
        : tx.purchaseOrder.create(args);
    });
    return serDoc(created);
  }
  /** Saves a draft again with new values (same number). Only a draft can be edited. */
  async updateOrder(actorId: string, id: string, dto: CreatePurchaseOrderDto) {
    return this.createOrder(actorId, dto, id);
  }

  async submitOrder(id: string) {
    const row = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!row) throw notFound('Purchase order');
    if (row.status !== 'DRAFT') throw conflict('Only DRAFT purchase orders can be submitted');
    // the books may have been locked since the draft was saved
    await assertBooksOpen(this.prisma, row.companyId, row.orderDate, 'Purchase order');
    const supplier = await this.prisma.supplier.findUniqueOrThrow({ where: { id: row.supplierId } });
    requireInAccounting('Supplier', supplier);
    refuseImport(supplier);
    const updated = await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'SUBMITTED' },
      include: PO_INCLUDE,
    });
    return serDoc(updated);
  }

  /**
   * Deletes a purchase order draft. It lives only in this system and a draft holds no stock or quantity, so
   * the row is kept as DELETED (number and who/when stay) and hidden from lists.
   */
  async deleteOrder(actorId: string, id: string) {
    const row = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!row) throw notFound('Purchase order');
    if (row.status !== 'DRAFT')
      throw conflict('Only a draft can be deleted. Cancel a submitted purchase order instead.');
    await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'DELETED', deletedAt: new Date(), deletedById: actorId },
    });
    return { id, code: row.code, status: 'DELETED' as const };
  }

  /** Ends an order that is partly received or billed: the rest is not expected any more. */
  async closeOrder(id: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.purchaseOrder.findUnique({ where: { id } });
      if (!row) throw notFound('Purchase order');
      const billed = await tx.purchaseOrderItem.count({ where: { purchaseOrderId: id, billedQty: { gt: 0 } } });
      if (row.status !== 'PARTIALLY_RECEIVED' && !(row.status === 'SUBMITTED' && billed > 0))
        throw conflict('Only a partly received or billed order can be closed. Cancel an untouched one instead.');
      const drafts = await tx.purchaseReceipt.count({
        where: { ...(await this.receiptsOfOrder(tx, id)), status: 'DRAFT' },
      });
      if (drafts > 0) throw conflict('Submit or delete its draft purchase receipts first');
      return tx.purchaseOrder.update({ where: { id }, data: { status: 'CLOSED' }, include: PO_INCLUDE });
    });
    return serDoc(updated);
  }

  /** Opens a closed order again, at the status its quantities give it. */
  async reopenOrder(id: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.purchaseOrder.findUnique({ where: { id } });
      if (!row) throw notFound('Purchase order');
      if (row.status !== 'CLOSED') throw conflict('Only a closed order can be opened again');
      const lines = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: id } });
      const any = lines.some((l) => Number(l.receivedQty) > 0);
      return tx.purchaseOrder.update({
        where: { id },
        data: { status: any ? 'PARTIALLY_RECEIVED' : 'SUBMITTED' },
        include: PO_INCLUDE,
      });
    });
    return serDoc(updated);
  }

  async cancelOrder(actorId: string, id: string, reason: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.purchaseOrder.findUnique({ where: { id } });
      if (!row) throw notFound('Purchase order');
      if (row.status === 'CANCELLED') throw conflict('Purchase order is already cancelled');
      if (row.status === 'CLOSED') throw conflict('This order is closed: open it again first');
      if (row.status === 'RECEIVED' || row.status === 'PARTIALLY_RECEIVED') {
        throw conflict('Cannot cancel a purchase order that already has receipts');
      }
      const billed = await tx.purchaseOrderItem.count({
        where: { purchaseOrderId: id, billedQty: { gt: 0 } },
      });
      if (billed > 0)
        throw conflict('Cannot cancel: a purchase bill (even a draft) is raised against this order. Cancel the bill first.');
      await assertBooksOpen(tx, row.companyId, row.orderDate, 'Purchase order');
      const open = await tx.purchaseReceipt.count({
        where: { ...(await this.receiptsOfOrder(tx, id)), status: { notIn: ['CANCELLED', 'DELETED'] } },
      });
      if (open > 0) throw conflict('Cancel its draft purchase receipts first');
      return tx.purchaseOrder.update({
        where: { id },
        data: { status: 'CANCELLED', ...cancelStamp(actorId, reason) },
        include: PO_INCLUDE,
      });
    });
    return serDoc(updated);
  }

  // ---- Purchase Receipts ----

  /** One page of this list (the full list above stays for pick-lists). */
  async listPageReceipts(q: DocPageQuery): Promise<DocPage<ReturnType<typeof serDoc>>> {
    const { page, pageSize, skip, take } = pageWindow(q);
    const where = pageWhere<Prisma.PurchaseReceiptWhereInput>(q, 'supplier');
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.purchaseReceipt.findMany({
        where,
        include: PR_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.purchaseReceipt.count({ where }),
    ]);
    return { docs: rows.map(serDoc), total, page, pageSize };
  }

  async listReceipts(q: PurchaseReceiptListQuery = {}) {
    const rows = await this.prisma.purchaseReceipt.findMany({
      where: {
        NOT: { status: 'DELETED' },
        ...(q.supplierId || q.partyId ? { supplierId: (q.supplierId ?? q.partyId)! } : {}),
        ...(q.purchaseOrderId ? await this.receiptsOfOrder(this.prisma, q.purchaseOrderId) : {}),
        ...(q.submitted ? { status: 'SUBMITTED' as const } : {}),
      },
      include: PR_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(serDoc);
  }

  async getReceipt(id: string) {
    const row = await this.prisma.purchaseReceipt.findUnique({
      where: { id },
      include: PR_INCLUDE,
    });
    if (!row) throw notFound('Purchase receipt');
    return serDoc(row);
  }

  async createReceipt(actorId: string, dto: CreatePurchaseReceiptDto, editId?: string) {
    const co = await this.readyCompany();
    const created = await this.prisma.$transaction(async (tx) => {
      if (editId) {
        // Editing a draft: take its old lines away first, so the checks below do not count them twice.
        const cur = await tx.purchaseReceipt.findUnique({ where: { id: editId } });
        if (!cur) throw notFound('Purchase receipt');
        if (cur.status !== 'DRAFT') throw conflict('Only a draft can be edited');
        await tx.purchaseReceiptItem.deleteMany({ where: { purchaseReceiptId: editId } });
      }
      await this.requireActiveSupplier(tx, dto.supplierId);
      await this.requireActiveWarehouse(tx, dto.warehouseId);
      if (dto.purchaseOrderId) {
        const po = await tx.purchaseOrder.findUnique({ where: { id: dto.purchaseOrderId } });
        if (!po) throw notFound('Purchase order');
        if (po.status !== 'SUBMITTED' && po.status !== 'PARTIALLY_RECEIVED') {
          throw conflict('Purchase order must be SUBMITTED before receiving');
        }
        if (po.supplierId !== dto.supplierId)
          throw invalid('Purchase order belongs to a different supplier');
      }
      const settings = await tx.companySettings.findUnique({ where: { companyId: co.id } });
      await this.checkAgainstOrder(tx, dto, Number(settings?.receiptQtyTolerancePercent ?? 0));
      const lines = await this.buildLines(tx, dto.items);
      await requireLots(tx, { companyId: co.id, warehouseId: dto.warehouseId, direction: 'in', lines: dto.items });
      const totalAmount = lines.reduce((s, l) => s + l.amount, 0);
      await assertBooksOpen(tx, co.id, dto.receiptDate, 'Purchase receipt');
      assertNotFuture(dto.receiptDate, 'Purchase receipt');
      const code = editId
        ? (await tx.purchaseReceipt.findUniqueOrThrow({ where: { id: editId } })).code
        : await nextDocCode(tx, co.id, 'PR');
      const args = {
        data: {
          companyId: co.id,
          code,
          supplierId: dto.supplierId,
          purchaseOrderId: dto.purchaseOrderId ?? null,
          warehouseId: dto.warehouseId,
          receiptDate: new Date(dto.receiptDate),
          supplierChallanNo: dto.supplierChallanNo ?? null,
          totalAmount,
          notes: dto.notes ?? null,
          ...(editId ? {} : { createdById: actorId }),
          items: {
            create: lines.map((l, i) => ({
              ...l,
              poItemId: dto.items[i].poItemId ?? null,
              lotNumber: dto.items[i].lotNumber ?? null,
            })),
          },
        },
        include: PR_INCLUDE,
      };
      return editId
        ? tx.purchaseReceipt.update({ where: { id: editId }, ...args })
        : tx.purchaseReceipt.create(args);
    });
    return serDoc(created);
  }
  /** Saves a draft again with new values (same number). Only a draft can be edited. */
  async updateReceipt(actorId: string, id: string, dto: CreatePurchaseReceiptDto) {
    return this.createReceipt(actorId, dto, id);
  }

  async submitReceipt(id: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const pr = await tx.purchaseReceipt.findUnique({ where: { id }, include: { items: true } });
      if (!pr) throw notFound('Purchase receipt');
      if (pr.status !== 'DRAFT') throw conflict('Only DRAFT purchase receipts can be submitted');
      // the books may have been locked since the draft was saved
      await assertBooksOpen(tx, pr.companyId, pr.receiptDate, 'Purchase receipt');
      const supplier = await tx.supplier.findUniqueOrThrow({ where: { id: pr.supplierId } });
      requireInAccounting('Supplier', supplier);
      refuseImport(supplier);
      const settings = await tx.companySettings.findUnique({ where: { companyId: pr.companyId } });
      const tolerance = Number(settings?.receiptQtyTolerancePercent ?? 0);
      await requireLots(tx, { companyId: pr.companyId, warehouseId: pr.warehouseId, direction: 'in', lines: pr.items });

      for (const line of pr.items) {
        await tx.stockLedgerEntry.create({
          data: {
            companyId: pr.companyId,
            itemId: line.itemId,
            warehouseId: pr.warehouseId,
            uomId: line.uomId,
            lotNumber: line.lotNumber ?? '',
            voucherType: 'PURCHASE_RECEIPT',
            voucherId: pr.id,
            qtyDelta: line.qty,
            rate: line.rate,
            postingDate: pr.receiptDate,
          },
        });
        if (line.poItemId) {
          // Atomic increment first, then check: two receipts submitted at once cannot both pass.
          const poLine = await tx.purchaseOrderItem.update({
            where: { id: line.poItemId },
            data: { receivedQty: { increment: line.qty } },
          });
          const byBill = await directlyBilledQty(tx, 'purchase', line.poItemId);
          const problem = receiptQtyProblem({
            requested: Number(line.qty),
            ordered: Number(poLine.qty),
            alreadyTaken: Number(poLine.receivedQty) - Number(line.qty) + byBill,
            tolerancePercent: tolerance,
          });
          if (problem)
            throw invalid(
              byBill > 0
                ? alreadyCountedMessage('purchase', byBill, Number(poLine.qty) - (Number(poLine.receivedQty) - Number(line.qty)) - byBill)
                : problem,
            );
        }
      }
      // a receipt may cover lines of several orders: refresh every order it touched
      for (const orderId of await this.ordersTouched(tx, pr)) {
        const poItems = await tx.purchaseOrderItem.findMany({
          where: { purchaseOrderId: orderId },
        });
        const allReceived = poItems.every((x) => Number(x.receivedQty) >= Number(x.qty));
        await tx.purchaseOrder.update({
          where: { id: orderId },
          data: { status: allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED' },
        });
      }
      return tx.purchaseReceipt.update({
        where: { id },
        data: { status: 'SUBMITTED' },
        include: PR_INCLUDE,
      });
    });
    return serDoc(updated);
  }

  /**
   * Cancels a receipt. A submitted receipt takes its goods back out of stock, so it cannot be
   * cancelled once the goods were returned, billed, or already sold.
   */
  /**
   * Deletes a purchase receipt draft. It lives only in this system and a draft holds no stock or quantity, so
   * the row is kept as DELETED (number and who/when stay) and hidden from lists.
   */
  async deleteReceipt(actorId: string, id: string) {
    const row = await this.prisma.purchaseReceipt.findUnique({ where: { id } });
    if (!row) throw notFound('Purchase receipt');
    if (row.status !== 'DRAFT')
      throw conflict('Only a draft can be deleted. Cancel a submitted purchase receipt instead.');
    await this.prisma.purchaseReceipt.update({
      where: { id },
      data: { status: 'DELETED', deletedAt: new Date(), deletedById: actorId },
    });
    return { id, code: row.code, status: 'DELETED' as const };
  }

  async cancelReceipt(actorId: string, id: string, reason: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const pr = await tx.purchaseReceipt.findUnique({ where: { id }, include: { items: true } });
      if (!pr) throw notFound('Purchase receipt');
      if (pr.status === 'CANCELLED') throw conflict('Purchase receipt is already cancelled');
      if (pr.status === 'SUBMITTED') {
        await assertBooksOpen(tx, pr.companyId, pr.receiptDate, 'Purchase receipt');
        const returns = await tx.purchaseReturn.count({
          where: { purchaseReceiptId: id, status: { notIn: ['CANCELLED', 'DELETED'] } },
        });
        if (returns > 0) throw conflict('Cancel its purchase returns first');
        if (pr.items.some((l) => Number(l.billedQty) > 0)) {
          throw conflict('Cannot cancel: a purchase invoice is raised against this receipt');
        }
        const settings = await tx.companySettings.findUnique({
          where: { companyId: pr.companyId },
        });
        await reverseStock(tx, 'PURCHASE_RECEIPT', id, Boolean(settings?.negativeStockAllowed));
        for (const line of pr.items) {
          if (line.poItemId) {
            await tx.purchaseOrderItem.update({
              where: { id: line.poItemId },
              data: { receivedQty: { decrement: line.qty } },
            });
          }
        }
        for (const orderId of await this.ordersTouched(tx, pr)) {
          const poItems = await tx.purchaseOrderItem.findMany({
            where: { purchaseOrderId: orderId },
          });
          const any = poItems.some((x) => Number(x.receivedQty) > 0);
          const all = poItems.every((x) => Number(x.receivedQty) >= Number(x.qty));
          await tx.purchaseOrder.updateMany({
            where: { id: orderId, status: { not: 'CLOSED' } },
            data: { status: all ? 'RECEIVED' : any ? 'PARTIALLY_RECEIVED' : 'SUBMITTED' },
          });
        }
      }
      return tx.purchaseReceipt.update({
        where: { id },
        data: { status: 'CANCELLED', ...cancelStamp(actorId, reason) },
        include: PR_INCLUDE,
      });
    });
    return serDoc(updated);
  }

  // ---- Purchase Returns ----

  /** One page of this list (the full list above stays for pick-lists). */
  async listPageReturns(q: DocPageQuery): Promise<DocPage<ReturnType<typeof serDoc>>> {
    const { page, pageSize, skip, take } = pageWindow(q);
    const where = pageWhere<Prisma.PurchaseReturnWhereInput>(q, 'supplier');
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.purchaseReturn.findMany({
        where,
        include: PRET_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.purchaseReturn.count({ where }),
    ]);
    return { docs: rows.map(serDoc), total, page, pageSize };
  }

  async listReturns() {
    const rows = await this.prisma.purchaseReturn.findMany({
      where: { status: { not: 'DELETED' } },
      include: PRET_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(serDoc);
  }

  async getReturn(id: string) {
    const row = await this.prisma.purchaseReturn.findUnique({
      where: { id },
      include: PRET_INCLUDE,
    });
    if (!row) throw notFound('Purchase return');
    return serDoc(row);
  }

  async createReturn(actorId: string, dto: CreatePurchaseReturnDto, editId?: string) {
    const co = await this.readyCompany();
    const created = await this.prisma.$transaction(async (tx) => {
      if (editId) {
        // Editing a draft: take its old lines away first, so the checks below do not count them twice.
        const cur = await tx.purchaseReturn.findUnique({ where: { id: editId } });
        if (!cur) throw notFound('Purchase return');
        if (cur.status !== 'DRAFT') throw conflict('Only a draft can be edited');
        await tx.purchaseReturnItem.deleteMany({ where: { purchaseReturnId: editId } });
      }
      const pr = await tx.purchaseReceipt.findUnique({
        where: { id: dto.purchaseReceiptId },
        include: { items: true },
      });
      if (!pr) throw notFound('Purchase receipt');
      if (pr.status !== 'SUBMITTED')
        throw conflict('Purchase receipt must be SUBMITTED before returning');
      assertNotBefore(
        dto.returnDate,
        pr.receiptDate,
        `Return date ${dto.returnDate} is before the receipt date ${pr.receiptDate.toISOString().slice(0, 10)}`,
      );

      const lines = [];
      const takenNow = new Map<string, number>();
      for (const reqLine of dto.items) {
        const prItem = pr.items.find((x) => x.id === reqLine.prItemId);
        if (!prItem) throw notFound('Purchase receipt line');
        // Other draft returns on this line will take their share when submitted: count them now,
        // so a second draft that cannot be submitted is refused at save.
        const drafts = await tx.purchaseReturnItem.aggregate({
          _sum: { qty: true },
          where: { prItemId: prItem.id, purchaseReturn: { status: 'DRAFT' } },
        });
        const draftNotes = await tx.debitNoteItem.aggregate({
          _sum: { goodsBackQty: true },
          where: { piItem: { prItemId: prItem.id }, debitNote: { status: 'DRAFT' } },
        });
        const draftQty =
          Number(drafts._sum.qty ?? 0) +
          Number(draftNotes._sum.goodsBackQty ?? 0) +
          (takenNow.get(prItem.id) ?? 0);
        // Goods that are already billed go back through a debit note (tick the goods on it), not a return.
        const avail = Number(prItem.qty) - Number(prItem.returnedQty) - Number(prItem.billedQty) - draftQty;
        if (reqLine.qty > avail && Number(prItem.billedQty) > 0 && reqLine.qty <= avail + Number(prItem.billedQty)) {
          throw invalid(
            `Only ${Math.max(0, avail)} of this line can still be returned: the rest is already billed. Raise a debit note and tick the goods on it instead`,
          );
        }
        if (reqLine.qty > avail) {
          throw invalid(
            draftQty > 0
              ? `Return qty (${reqLine.qty}) exceeds what is left to return (${Math.max(0, avail)}); other draft returns already cover ${draftQty}`
              : `Return qty (${reqLine.qty}) exceeds available received qty (${avail})`,
          );
        }
        takenNow.set(prItem.id, (takenNow.get(prItem.id) ?? 0) + reqLine.qty);
        const rate = Number(prItem.rate);
        lines.push({
          prItemId: prItem.id,
          itemId: prItem.itemId,
          uomId: prItem.uomId,
          qty: reqLine.qty,
          rate,
          amount: round2(reqLine.qty * rate),
          lotNumber: prItem.lotNumber,
        });
      }
      const totalAmount = lines.reduce((s, l) => s + l.amount, 0);
      await assertBooksOpen(tx, co.id, dto.returnDate, 'Purchase return');
      assertNotFuture(dto.returnDate, 'Purchase return');
      const code = editId
        ? (await tx.purchaseReturn.findUniqueOrThrow({ where: { id: editId } })).code
        : await nextDocCode(tx, co.id, 'PRET');
      const args = {
        data: {
          companyId: co.id,
          code,
          purchaseReceiptId: pr.id,
          supplierId: pr.supplierId,
          returnDate: new Date(dto.returnDate),
          reason: dto.reason ?? null,
          totalAmount,
          ...(editId ? {} : { createdById: actorId }),
          items: { create: lines },
        },
        include: PRET_INCLUDE,
      };
      return editId
        ? tx.purchaseReturn.update({ where: { id: editId }, ...args })
        : tx.purchaseReturn.create(args);
    });
    return serDoc(created);
  }
  /** Saves a draft again with new values (same number). Only a draft can be edited. */
  async updateReturn(actorId: string, id: string, dto: CreatePurchaseReturnDto) {
    return this.createReturn(actorId, dto, id);
  }

  async submitReturn(id: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const ret = await tx.purchaseReturn.findUnique({
        where: { id },
        include: { items: true, purchaseReceipt: true },
      });
      if (!ret) throw notFound('Purchase return');
      if (ret.status !== 'DRAFT') throw conflict('Only DRAFT purchase returns can be submitted');
      // the books may have been locked since the draft was saved
      await assertBooksOpen(tx, ret.companyId, ret.returnDate, 'Purchase return');
      const settings = await tx.companySettings.findUnique({ where: { companyId: ret.companyId } });

      for (const line of ret.items) {
        const warehouseId = ret.purchaseReceipt.warehouseId;
        await lockStock(tx, ret.companyId, line.itemId, warehouseId);
        // Atomic increment first, then check: two returns submitted at once cannot both pass.
        const prItem = await tx.purchaseReceiptItem.update({
          where: { id: line.prItemId },
          data: { returnedQty: { increment: line.qty } },
        });
        if (Number(prItem.returnedQty) > Number(prItem.qty)) {
          throw conflict('Return qty exceeds remaining qty on receipt line');
        }
        // Goods already sold or sent back cannot be returned to the supplier (unless the company allows negative stock).
        const stock = await tx.stockLedgerEntry.aggregate({
          where: {
            companyId: ret.companyId,
            itemId: line.itemId,
            warehouseId,
            uomId: line.uomId,
            ...(line.lotNumber ? { lotNumber: line.lotNumber } : {}),
          },
          _sum: { qtyDelta: true },
        });
        const avail = Number(stock._sum.qtyDelta ?? 0);
        if (Number(line.qty) > avail && !settings?.negativeStockAllowed) {
          throw conflict(
            `Insufficient stock to return (available: ${avail}, requested: ${line.qty})`,
          );
        }
        await tx.stockLedgerEntry.create({
          data: {
            companyId: ret.companyId,
            itemId: line.itemId,
            warehouseId: ret.purchaseReceipt.warehouseId,
            uomId: line.uomId,
            lotNumber: line.lotNumber ?? '',
            voucherType: 'PURCHASE_RETURN',
            voucherId: ret.id,
            qtyDelta: -Number(line.qty),
            rate: line.rate,
            postingDate: ret.returnDate,
          },
        });
      }
      return tx.purchaseReturn.update({
        where: { id },
        data: { status: 'SUBMITTED' },
        include: PRET_INCLUDE,
      });
    });
    return serDoc(updated);
  }

  /**
   * Deletes a purchase return draft. It lives only in this system and a draft holds no stock or quantity, so
   * the row is kept as DELETED (number and who/when stay) and hidden from lists.
   */
  async deleteReturn(actorId: string, id: string) {
    const row = await this.prisma.purchaseReturn.findUnique({ where: { id } });
    if (!row) throw notFound('Purchase return');
    if (row.status !== 'DRAFT')
      throw conflict('Only a draft can be deleted. Cancel a submitted purchase return instead.');
    await this.prisma.purchaseReturn.update({
      where: { id },
      data: { status: 'DELETED', deletedAt: new Date(), deletedById: actorId },
    });
    return { id, code: row.code, status: 'DELETED' as const };
  }

  /** Cancels a purchase return: the goods come back into stock and the receipt line can be returned again. */
  async cancelReturn(actorId: string, id: string, reason: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const ret = await tx.purchaseReturn.findUnique({ where: { id }, include: { items: true } });
      if (!ret) throw notFound('Purchase return');
      if (ret.status === 'CANCELLED') throw conflict('Purchase return is already cancelled');
      if (ret.status === 'SUBMITTED') {
        await assertBooksOpen(tx, ret.companyId, ret.returnDate, 'Purchase return');
        const settings = await tx.companySettings.findUnique({
          where: { companyId: ret.companyId },
        });
        await reverseStock(tx, 'PURCHASE_RETURN', id, Boolean(settings?.negativeStockAllowed));
        for (const line of ret.items) {
          await tx.purchaseReceiptItem.update({
            where: { id: line.prItemId },
            data: { returnedQty: { decrement: line.qty } },
          });
        }
      }
      return tx.purchaseReturn.update({
        where: { id },
        data: { status: 'CANCELLED', ...cancelStamp(actorId, reason) },
        include: PRET_INCLUDE,
      });
    });
    return serDoc(updated);
  }

  // ---- Local Stock Balance ----

  async stockBalance(q: StockBalanceQuery) {
    const rows = await this.prisma.stockLedgerEntry.groupBy({
      by: ['itemId', 'warehouseId', 'uomId', 'lotNumber'],
      where: {
        ...(q.itemId ? { itemId: q.itemId } : {}),
        ...(q.warehouseId ? { warehouseId: q.warehouseId } : {}),
      },
      _sum: { qtyDelta: true },
    });
    return rows.map((r) => ({
      itemId: r.itemId,
      warehouseId: r.warehouseId,
      uomId: r.uomId,
      lotNumber: r.lotNumber || null,
      qty: Number(r._sum.qtyDelta ?? 0),
    }));
  }

  /** Every stock movement, newest first: why a balance is what it is (cancelled documents show as reversals). */
  async stockLedger(q: StockLedgerQuery) {
    const rows = await this.prisma.stockLedgerEntry.findMany({
      where: {
        ...(q.itemId ? { itemId: q.itemId } : {}),
        ...(q.warehouseId ? { warehouseId: q.warehouseId } : {}),
      },
      include: {
        item: { select: { id: true, itemCode: true, itemName: true } },
        warehouse: { select: { id: true, name: true } },
        uom: { select: { id: true, name: true } },
      },
      orderBy: [{ postingDate: 'desc' }, { createdAt: 'desc' }],
      take: q.limit ?? 100,
    });
    return rows.map((r) => ({
      id: r.id,
      postingDate: r.postingDate,
      voucherType: r.voucherType,
      voucherId: r.voucherId,
      item: r.item,
      warehouse: r.warehouse,
      uom: r.uom,
      lotNumber: r.lotNumber || null,
      qtyDelta: Number(r.qtyDelta),
      rate: Number(r.rate),
      isReversal: r.isReversal,
    }));
  }

  // ---- Helpers ----

  private async readyCompany(): Promise<Company> {
    const company = await selectedCompany(this.prisma);
    if (!company) throw notFound('Company (none set up yet)');
    if (!company.accountingReadyAt) {
      throw conflict('The company is not ready in accounting yet: wait for its sync to succeed');
    }
    return company;
  }

  private async requireActiveSupplier(tx: Tx, id: string) {
    const s = await tx.supplier.findUnique({ where: { id } });
    if (!s) throw notFound('Supplier');
    if (!s.isActive) throw conflict(`Supplier "${s.name}" is disabled`);
    requireInAccounting('Supplier', s);
    refuseImport(s);
    return s;
  }

  private async requireActiveWarehouse(tx: Tx, id: string) {
    const w = await tx.masterListEntry.findUnique({ where: { id } });
    if (!w || w.listType !== 'WAREHOUSE') throw notFound('Warehouse');
    if (!w.isActive) throw conflict(`Warehouse "${w.name}" is disabled`);
    return w;
  }

  /** Filter: receipts linked to an order, by the header or through any of their lines. */
  private async receiptsOfOrder(db: Tx | PrismaService, orderId: string) {
    const lines = await db.purchaseOrderItem.findMany({
      where: { purchaseOrderId: orderId },
      select: { id: true },
    });
    return {
      OR: [
        { purchaseOrderId: orderId },
        { items: { some: { poItemId: { in: lines.map((x) => x.id) } } } },
      ],
    };
  }

  /** Every order a receipt touches: its header order plus the orders of its lines. */
  private async ordersTouched(
    tx: Tx,
    pr: { purchaseOrderId: string | null; items: { poItemId: string | null }[] },
  ) {
    const ids = new Set<string>();
    if (pr.purchaseOrderId) ids.add(pr.purchaseOrderId);
    const lineIds = pr.items.map((x) => x.poItemId).filter((x): x is string => Boolean(x));
    if (lineIds.length) {
      const rows = await tx.purchaseOrderItem.findMany({
        where: { id: { in: lineIds } },
        select: { purchaseOrderId: true },
      });
      for (const r of rows) ids.add(r.purchaseOrderId);
    }
    return [...ids];
  }

  /** Receipt lines must belong to the chosen PO and fit its pending qty (other draft receipts count). */
  private async checkAgainstOrder(tx: Tx, dto: CreatePurchaseReceiptDto, tolerancePercent: number) {
    const taken = new Map<string, number>();
    for (const l of dto.items) {
      if (!l.poItemId) {
        if (dto.purchaseOrderId)
          throw invalid('Every line of a receipt against a purchase order must pick an order line');
        continue;
      }
      const poLine = await tx.purchaseOrderItem.findUnique({ where: { id: l.poItemId } });
      if (!poLine) throw notFound('Purchase order line');
      // Without a header order, lines may come from several orders of the same supplier.
      if (dto.purchaseOrderId && poLine.purchaseOrderId !== dto.purchaseOrderId) {
        throw invalid('Line does not belong to the chosen purchase order');
      }
      const lineOrder = await tx.purchaseOrder.findUnique({
        where: { id: poLine.purchaseOrderId },
      });
      if (!lineOrder) throw notFound('Purchase order');
      if (lineOrder.supplierId !== dto.supplierId)
        throw invalid('Purchase order belongs to a different supplier');
      assertNotBefore(
        dto.receiptDate,
        lineOrder.orderDate,
        `Receipt date ${dto.receiptDate} is before the date of purchase order ${lineOrder.code} (${lineOrder.orderDate.toISOString().slice(0, 10)})`,
      );
      if (lineOrder.status !== 'SUBMITTED' && lineOrder.status !== 'PARTIALLY_RECEIVED') {
        throw conflict(`Purchase order ${lineOrder.code} must be SUBMITTED before receiving`);
      }
      if (poLine.itemId !== l.itemId)
        throw invalid('Receipt line item differs from the order line item');
      if (poLine.uomId !== l.uomId)
        throw invalid('Receipt line unit differs from the order line unit');
      const drafts = await tx.purchaseReceiptItem.aggregate({
        _sum: { qty: true },
        where: { poItemId: l.poItemId, purchaseReceipt: { status: 'DRAFT' } },
      });
      const sameRequest = taken.get(l.poItemId) ?? 0;
      const byBill = await directlyBilledQty(tx, 'purchase', l.poItemId);
      const problem = receiptQtyProblem({
        requested: l.qty,
        ordered: Number(poLine.qty),
        alreadyTaken:
          Number(poLine.receivedQty) + Number(drafts._sum.qty ?? 0) + sameRequest + byBill,
        tolerancePercent,
      });
      if (problem)
        throw invalid(
          byBill > 0
            ? alreadyCountedMessage(
                'purchase',
                byBill,
                Number(poLine.qty) - Number(poLine.receivedQty) - Number(drafts._sum.qty ?? 0) - sameRequest - byBill,
              )
            : problem,
        );
      taken.set(l.poItemId, sameRequest + l.qty);
    }
  }

  private async buildLines(
    tx: Tx,
    lines: { itemId: string; uomId: string; qty: number; rate: number }[],
  ) {
    const out = [];
    for (const l of lines) {
      const item = await tx.item.findUnique({ where: { id: l.itemId } });
      if (!item) throw notFound('Item');
      if (!item.isActive) throw conflict(`Item "${item.itemCode}" is disabled`);
      requireItemInAccounting(item);
      const uom = await tx.masterListEntry.findUnique({ where: { id: l.uomId } });
      if (!uom || uom.listType !== 'UOM') throw notFound('Unit');
      out.push({
        itemId: l.itemId,
        uomId: l.uomId,
        qty: l.qty,
        rate: l.rate,
        amount: round2(l.qty * l.rate),
      });
    }
    return out;
  }
}

function cancelStamp(actorId: string, reason: string) {
  return { cancelledAt: new Date(), cancelledById: actorId, cancelReason: reason };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function serDoc<T extends { totalAmount: Prisma.Decimal }>(d: T) {
  return { ...d, totalAmount: Number(d.totalAmount) };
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
