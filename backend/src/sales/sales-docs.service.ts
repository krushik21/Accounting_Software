import { requireLots } from '../common/lot-check.js';
import { requireInAccounting, requireItemInAccounting } from '../common/party/party-ready.js';
import { reverseStock } from '../common/stock-reversal.js';
import { assertNotBefore, assertNotFuture } from '../common/date-order.js';
import { pageWhere, pageWindow, type DocPage, type DocPageQuery } from '../common/doc-page.js';
import { lockStock } from '../common/stock-lock.js';
import { firstStockShortage, shortageMessage } from '../common/stock-check.js';
import { alreadyCountedMessage, directlyBilledQty } from '../common/invoice-stock.js';
import { receiptQtyProblem } from '../common/tax/receipt-quantity.js';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { assertBooksOpen } from '../common/books-lock.js';
import { nextDocCode } from '../common/doc-number.js';
import { Prisma, type Company } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateDeliveryNoteDto,
  CreateSalesOrderDto,
  CreateSalesReturnDto,
} from './dto/sales.dto.js';
import { selectedCompany } from '../common/company-context.js';

type Tx = Prisma.TransactionClient;

const SO_INCLUDE = {
  customer: { select: { id: true, code: true, name: true } },
  paymentTerms: { select: { id: true, name: true, discountPercent: true, discountDays: true } },
  items: {
    include: {
      item: { select: { id: true, itemCode: true, itemName: true } },
      uom: { select: { id: true, name: true } },
    },
  },
};

const DLN_INCLUDE = {
  customer: { select: { id: true, code: true, name: true } },
  warehouse: { select: { id: true, name: true } },
  items: {
    include: {
      item: { select: { id: true, itemCode: true, itemName: true, trackLots: true } },
      uom: { select: { id: true, name: true } },
    },
  },
};

const SRET_INCLUDE = {
  customer: { select: { id: true, code: true, name: true } },
  deliveryNote: { select: { id: true, code: true } },
  items: {
    include: {
      item: { select: { id: true, itemCode: true, itemName: true } },
      uom: { select: { id: true, name: true } },
    },
  },
};

@Injectable()
export class SalesDocsService {
  constructor(private readonly prisma: PrismaService) {}

  // ---- Sales Orders ----

  /**
   * Order lines do not store what was sent back (the receipt / delivery line does). Add it to each line so
   * the screen can tell "all billed" from "some still to bill" when part of the order went back.
   */
  private async withReturned<T extends { items: { id: string }[] }>(
    orders: T[],
  ): Promise<(T & { items: { id: string; returnedQty: number }[] })[]> {
    const ids = orders.flatMap((o) => o.items.map((l) => l.id));
    const sums = ids.length
      ? await this.prisma.deliveryNoteItem.groupBy({
          by: ['soItemId'],
          where: { soItemId: { in: ids }, deliveryNote: { status: 'SUBMITTED' } },
          _sum: { returnedQty: true },
        })
      : [];
    const byLine = new Map(sums.map((r) => [r.soItemId as string, Number(r._sum.returnedQty ?? 0)]));
    // Goods a bill / invoice made straight from the order already moved in stock: no receipt / delivery is needed for them.
    const direct = ids.length
      ? await this.prisma.salesInvoiceItem.groupBy({
          by: ['soItemId'],
          where: {
            soItemId: { in: ids },
            dlnItemId: null,
            item: { itemType: 'GOODS' },
            salesInvoice: { status: { notIn: ['CANCELLED', 'DELETED'] } },
          },
          _sum: { qty: true },
        })
      : [];
    const directBy = new Map(direct.map((r) => [r.soItemId as string, Number(r._sum.qty ?? 0)]));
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
    const where = pageWhere<Prisma.SalesOrderWhereInput>(q, 'customer', { kind: 'salesOrder' });
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.salesOrder.findMany({
        where,
        include: SO_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.salesOrder.count({ where }),
    ]);
    return { docs: (await this.withReturned(rows)).map(serDoc), total, page, pageSize };
  }

  async listOrders(partyId?: string) {
    const rows = await this.prisma.salesOrder.findMany({
      where: { status: { not: 'DELETED' }, ...(partyId ? { customerId: partyId } : {}) },
      include: SO_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return (await this.withReturned(rows)).map(serDoc);
  }

  async getOrder(id: string) {
    const row = await this.prisma.salesOrder.findUnique({ where: { id }, include: SO_INCLUDE });
    if (!row) throw notFound('Sales order');
    return serDoc((await this.withReturned([row]))[0]);
  }

  async createOrder(actorId: string, dto: CreateSalesOrderDto, editId?: string) {
    const co = await this.readyCompany();
    const created = await this.prisma.$transaction(async (tx) => {
      if (editId) {
        // Editing a draft: take its old lines away first, so the checks below do not count them twice.
        const cur = await tx.salesOrder.findUnique({ where: { id: editId } });
        if (!cur) throw notFound('Sales order');
        if (cur.status !== 'DRAFT') throw conflict('Only a draft can be edited');
        await tx.salesOrderItem.deleteMany({ where: { salesOrderId: editId } });
      }
      await this.requireActiveCustomer(tx, dto.customerId);
      const lines = await this.buildLines(tx, dto.items);
      const totalAmount = lines.reduce((s, l) => s + l.amount, 0);
      await assertBooksOpen(tx, co.id, dto.orderDate, 'Sales order');
      assertNotFuture(dto.orderDate, 'Sales order');
      const code = editId
        ? (await tx.salesOrder.findUniqueOrThrow({ where: { id: editId } })).code
        : await nextDocCode(tx, co.id, 'SO');
      const args = {
        data: {
          companyId: co.id,
          code,
          customerId: dto.customerId,
          orderDate: new Date(dto.orderDate),
          expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : null,
          paymentTermsId: dto.paymentTermsId ?? null,
          totalAmount,
          notes: dto.notes ?? null,
          ...(editId ? {} : { createdById: actorId }),
          items: { create: lines },
        },
        include: SO_INCLUDE,
      };
      return editId
        ? tx.salesOrder.update({ where: { id: editId }, ...args })
        : tx.salesOrder.create(args);
    });
    return serDoc(created);
  }
  /** Saves a draft again with new values (same number). Only a draft can be edited. */
  async updateOrder(actorId: string, id: string, dto: CreateSalesOrderDto) {
    return this.createOrder(actorId, dto, id);
  }

  async submitOrder(id: string) {
    const row = await this.prisma.salesOrder.findUnique({ where: { id } });
    if (!row) throw notFound('Sales order');
    if (row.status !== 'DRAFT') throw conflict('Only DRAFT sales orders can be submitted');
    // the books may have been locked since the draft was saved
    await assertBooksOpen(this.prisma, row.companyId, row.orderDate, 'Sales order');
    requireInAccounting(
      'Customer',
      await this.prisma.customer.findUniqueOrThrow({ where: { id: row.customerId } }),
    );
    const updated = await this.prisma.salesOrder.update({
      where: { id },
      data: { status: 'SUBMITTED' },
      include: SO_INCLUDE,
    });
    return serDoc(updated);
  }

  /**
   * Deletes a sales order draft. It lives only in this system and a draft holds no stock or quantity, so
   * the row is kept as DELETED (number and who/when stay) and hidden from lists.
   */
  async deleteOrder(actorId: string, id: string) {
    const row = await this.prisma.salesOrder.findUnique({ where: { id } });
    if (!row) throw notFound('Sales order');
    if (row.status !== 'DRAFT')
      throw conflict('Only a draft can be deleted. Cancel a submitted sales order instead.');
    await this.prisma.salesOrder.update({
      where: { id },
      data: { status: 'DELETED', deletedAt: new Date(), deletedById: actorId },
    });
    return { id, code: row.code, status: 'DELETED' as const };
  }

  /** Ends an order that is partly delivered or billed: the rest is not expected any more. */
  async closeOrder(id: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.salesOrder.findUnique({ where: { id } });
      if (!row) throw notFound('Sales order');
      const billed = await tx.salesOrderItem.count({ where: { salesOrderId: id, billedQty: { gt: 0 } } });
      if (row.status !== 'PARTIALLY_DELIVERED' && !(row.status === 'SUBMITTED' && billed > 0))
        throw conflict('Only a partly delivered or billed order can be closed. Cancel an untouched one instead.');
      const drafts = await tx.deliveryNote.count({
        where: { ...(await this.deliveriesOfOrder(tx, id)), status: 'DRAFT' },
      });
      if (drafts > 0) throw conflict('Submit or delete its draft delivery notes first');
      return tx.salesOrder.update({ where: { id }, data: { status: 'CLOSED' }, include: SO_INCLUDE });
    });
    return serDoc(updated);
  }

  /** Opens a closed order again, at the status its quantities give it. */
  async reopenOrder(id: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.salesOrder.findUnique({ where: { id } });
      if (!row) throw notFound('Sales order');
      if (row.status !== 'CLOSED') throw conflict('Only a closed order can be opened again');
      const lines = await tx.salesOrderItem.findMany({ where: { salesOrderId: id } });
      const any = lines.some((l) => Number(l.deliveredQty) > 0);
      return tx.salesOrder.update({
        where: { id },
        data: { status: any ? 'PARTIALLY_DELIVERED' : 'SUBMITTED' },
        include: SO_INCLUDE,
      });
    });
    return serDoc(updated);
  }

  async cancelOrder(actorId: string, id: string, reason: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.salesOrder.findUnique({ where: { id } });
      if (!row) throw notFound('Sales order');
      if (row.status === 'CANCELLED') throw conflict('Sales order is already cancelled');
      if (row.status === 'CLOSED') throw conflict('This order is closed: open it again first');
      if (row.status === 'DELIVERED' || row.status === 'PARTIALLY_DELIVERED') {
        throw conflict('Cannot cancel a sales order that already has deliveries');
      }
      const billed = await tx.salesOrderItem.count({
        where: { salesOrderId: id, billedQty: { gt: 0 } },
      });
      if (billed > 0)
        throw conflict('Cannot cancel: a sales invoice (even a draft) is raised against this order. Cancel the invoice first.');
      await assertBooksOpen(tx, row.companyId, row.orderDate, 'Sales order');
      const open = await tx.deliveryNote.count({
        where: { ...(await this.deliveriesOfOrder(tx, id)), status: { notIn: ['CANCELLED', 'DELETED'] } },
      });
      if (open > 0) throw conflict('Cancel its draft delivery notes first');
      return tx.salesOrder.update({
        where: { id },
        data: { status: 'CANCELLED', ...cancelStamp(actorId, reason) },
        include: SO_INCLUDE,
      });
    });
    return serDoc(updated);
  }

  // ---- Delivery Notes ----

  /** One page of this list (the full list above stays for pick-lists). */
  async listPageDeliveries(q: DocPageQuery): Promise<DocPage<ReturnType<typeof serDoc>>> {
    const { page, pageSize, skip, take } = pageWindow(q);
    const where = pageWhere<Prisma.DeliveryNoteWhereInput>(q, 'customer');
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.deliveryNote.findMany({
        where,
        include: DLN_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.deliveryNote.count({ where }),
    ]);
    return { docs: rows.map(serDoc), total, page, pageSize };
  }

  async listDeliveries(partyId?: string) {
    const rows = await this.prisma.deliveryNote.findMany({
      where: { status: { not: 'DELETED' }, ...(partyId ? { customerId: partyId } : {}) },
      include: DLN_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(serDoc);
  }

  async getDelivery(id: string) {
    const row = await this.prisma.deliveryNote.findUnique({ where: { id }, include: DLN_INCLUDE });
    if (!row) throw notFound('Delivery note');
    return serDoc(row);
  }

  async createDelivery(actorId: string, dto: CreateDeliveryNoteDto, editId?: string) {
    const co = await this.readyCompany();
    const created = await this.prisma.$transaction(async (tx) => {
      if (editId) {
        // Editing a draft: take its old lines away first, so the checks below do not count them twice.
        const cur = await tx.deliveryNote.findUnique({ where: { id: editId } });
        if (!cur) throw notFound('Delivery note');
        if (cur.status !== 'DRAFT') throw conflict('Only a draft can be edited');
        await tx.deliveryNoteItem.deleteMany({ where: { deliveryNoteId: editId } });
      }
      await this.requireActiveCustomer(tx, dto.customerId);
      await this.requireActiveWarehouse(tx, dto.warehouseId);
      if (dto.salesOrderId) {
        const so = await tx.salesOrder.findUnique({ where: { id: dto.salesOrderId } });
        if (!so) throw notFound('Sales order');
        if (so.status !== 'SUBMITTED' && so.status !== 'PARTIALLY_DELIVERED') {
          throw conflict('Sales order must be SUBMITTED before delivering');
        }
        if (so.customerId !== dto.customerId)
          throw invalid('Sales order belongs to a different customer');
      }
      const settings = await tx.companySettings.findUnique({ where: { companyId: co.id } });
      await this.checkAgainstOrder(tx, dto, Number(settings?.deliveryQtyTolerancePercent ?? 0));
      const lines = await this.buildLines(tx, dto.items);
      const totalAmount = lines.reduce((s, l) => s + l.amount, 0);
      await requireLots(tx, { companyId: co.id, warehouseId: dto.warehouseId, direction: 'out', lines: dto.items });
      if (!settings?.negativeStockAllowed) {
        // Catch it now, not at Submit: a delivery is the real dispatch of goods.
        const short = await firstStockShortage(
          tx,
          co.id,
          dto.warehouseId,
          lines.map((l, i) => ({ ...l, lotNumber: dto.items[i].lotNumber ?? null })),
        );
        if (short) throw conflict(short);
      }
      await assertBooksOpen(tx, co.id, dto.deliveryDate, 'Delivery note');
      assertNotFuture(dto.deliveryDate, 'Delivery note');
      const code = editId
        ? (await tx.deliveryNote.findUniqueOrThrow({ where: { id: editId } })).code
        : await nextDocCode(tx, co.id, 'DLN');
      const args = {
        data: {
          companyId: co.id,
          code,
          customerId: dto.customerId,
          salesOrderId: dto.salesOrderId ?? null,
          warehouseId: dto.warehouseId,
          deliveryDate: new Date(dto.deliveryDate),
          totalAmount,
          notes: dto.notes ?? null,
          ...(editId ? {} : { createdById: actorId }),
          items: {
            create: lines.map((l, i) => ({
              ...l,
              soItemId: dto.items[i].soItemId ?? null,
              lotNumber: dto.items[i].lotNumber ?? null,
            })),
          },
        },
        include: DLN_INCLUDE,
      };
      return editId
        ? tx.deliveryNote.update({ where: { id: editId }, ...args })
        : tx.deliveryNote.create(args);
    });
    return serDoc(created);
  }
  /** Saves a draft again with new values (same number). Only a draft can be edited. */
  async updateDelivery(actorId: string, id: string, dto: CreateDeliveryNoteDto) {
    return this.createDelivery(actorId, dto, id);
  }

  async submitDelivery(id: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const dln = await tx.deliveryNote.findUnique({ where: { id }, include: { items: true } });
      if (!dln) throw notFound('Delivery note');
      if (dln.status !== 'DRAFT') throw conflict('Only DRAFT delivery notes can be submitted');
      // the books may have been locked since the draft was saved
      await assertBooksOpen(tx, dln.companyId, dln.deliveryDate, 'Delivery note');
      requireInAccounting(
        'Customer',
        await tx.customer.findUniqueOrThrow({ where: { id: dln.customerId } }),
      );
      const settings = await tx.companySettings.findUnique({ where: { companyId: dln.companyId } });
      const tolerance = Number(settings?.deliveryQtyTolerancePercent ?? 0);
      await requireLots(tx, { companyId: dln.companyId, warehouseId: dln.warehouseId, direction: 'out', lines: dln.items });

      for (const line of dln.items) {
        await lockStock(tx, dln.companyId, line.itemId, dln.warehouseId);
        const stock = await tx.stockLedgerEntry.aggregate({
          where: {
            companyId: dln.companyId,
            itemId: line.itemId,
            warehouseId: dln.warehouseId,
            uomId: line.uomId,
            ...(line.lotNumber ? { lotNumber: line.lotNumber } : {}),
          },
          _sum: { qtyDelta: true },
        });
        const avail = Number(stock._sum.qtyDelta ?? 0);
        if (Number(line.qty) > avail && !settings?.negativeStockAllowed) {
          throw conflict(
            await shortageMessage(tx, line.itemId, dln.warehouseId, avail, Number(line.qty)),
          );
        }
        await tx.stockLedgerEntry.create({
          data: {
            companyId: dln.companyId,
            itemId: line.itemId,
            warehouseId: dln.warehouseId,
            uomId: line.uomId,
            lotNumber: line.lotNumber ?? '',
            voucherType: 'DELIVERY_NOTE',
            voucherId: dln.id,
            qtyDelta: -Number(line.qty),
            rate: line.rate,
            postingDate: dln.deliveryDate,
          },
        });
        if (line.soItemId) {
          // Atomic increment first, then check: two deliveries submitted at once cannot both pass.
          const soLine = await tx.salesOrderItem.update({
            where: { id: line.soItemId },
            data: { deliveredQty: { increment: line.qty } },
          });
          const byInvoice = await directlyBilledQty(tx, 'sales', line.soItemId);
          const problem = receiptQtyProblem({
            requested: Number(line.qty),
            ordered: Number(soLine.qty),
            alreadyTaken: Number(soLine.deliveredQty) - Number(line.qty) + byInvoice,
            tolerancePercent: tolerance,
            verb: 'Delivering',
          });
          if (problem)
            throw invalid(
              byInvoice > 0
                ? alreadyCountedMessage('sales', byInvoice, Number(soLine.qty) - (Number(soLine.deliveredQty) - Number(line.qty)) - byInvoice)
                : problem,
            );
        }
      }
      // a delivery may cover lines of several orders: refresh every order it touched
      for (const orderId of await this.ordersTouched(tx, dln)) {
        const soItems = await tx.salesOrderItem.findMany({ where: { salesOrderId: orderId } });
        const allDelivered = soItems.every((x) => Number(x.deliveredQty) >= Number(x.qty));
        await tx.salesOrder.update({
          where: { id: orderId },
          data: { status: allDelivered ? 'DELIVERED' : 'PARTIALLY_DELIVERED' },
        });
      }
      return tx.deliveryNote.update({
        where: { id },
        data: { status: 'SUBMITTED' },
        include: DLN_INCLUDE,
      });
    });
    return serDoc(updated);
  }

  /**
   * Deletes a delivery note draft. It lives only in this system and a draft holds no stock or quantity, so
   * the row is kept as DELETED (number and who/when stay) and hidden from lists.
   */
  async deleteDelivery(actorId: string, id: string) {
    const row = await this.prisma.deliveryNote.findUnique({ where: { id } });
    if (!row) throw notFound('Delivery note');
    if (row.status !== 'DRAFT')
      throw conflict('Only a draft can be deleted. Cancel a submitted delivery note instead.');
    await this.prisma.deliveryNote.update({
      where: { id },
      data: { status: 'DELETED', deletedAt: new Date(), deletedById: actorId },
    });
    return { id, code: row.code, status: 'DELETED' as const };
  }

  /** Cancels a delivery note: goods come back into stock. Blocked once returned or invoiced. */
  async cancelDelivery(actorId: string, id: string, reason: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const dln = await tx.deliveryNote.findUnique({ where: { id }, include: { items: true } });
      if (!dln) throw notFound('Delivery note');
      if (dln.status === 'CANCELLED') throw conflict('Delivery note is already cancelled');
      if (dln.status === 'SUBMITTED') {
        await assertBooksOpen(tx, dln.companyId, dln.deliveryDate, 'Delivery note');
        const returns = await tx.salesReturn.count({
          where: { deliveryNoteId: id, status: { notIn: ['CANCELLED', 'DELETED'] } },
        });
        if (returns > 0) throw conflict('Cancel its sales returns first');
        if (dln.items.some((l) => Number(l.billedQty) > 0)) {
          throw conflict('Cannot cancel: a sales invoice is raised against this delivery note');
        }
        const settings = await tx.companySettings.findUnique({
          where: { companyId: dln.companyId },
        });
        await reverseStock(tx, 'DELIVERY_NOTE', id, Boolean(settings?.negativeStockAllowed));
        for (const line of dln.items) {
          if (line.soItemId) {
            await tx.salesOrderItem.update({
              where: { id: line.soItemId },
              data: { deliveredQty: { decrement: line.qty } },
            });
          }
        }
        for (const orderId of await this.ordersTouched(tx, dln)) {
          const soItems = await tx.salesOrderItem.findMany({ where: { salesOrderId: orderId } });
          const any = soItems.some((x) => Number(x.deliveredQty) > 0);
          const all = soItems.every((x) => Number(x.deliveredQty) >= Number(x.qty));
          await tx.salesOrder.updateMany({
            where: { id: orderId, status: { not: 'CLOSED' } },
            data: { status: all ? 'DELIVERED' : any ? 'PARTIALLY_DELIVERED' : 'SUBMITTED' },
          });
        }
      }
      return tx.deliveryNote.update({
        where: { id },
        data: { status: 'CANCELLED', ...cancelStamp(actorId, reason) },
        include: DLN_INCLUDE,
      });
    });
    return serDoc(updated);
  }

  // ---- Sales Returns ----

  /** One page of this list (the full list above stays for pick-lists). */
  async listPageReturns(q: DocPageQuery): Promise<DocPage<ReturnType<typeof serDoc>>> {
    const { page, pageSize, skip, take } = pageWindow(q);
    const where = pageWhere<Prisma.SalesReturnWhereInput>(q, 'customer');
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.salesReturn.findMany({
        where,
        include: SRET_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.salesReturn.count({ where }),
    ]);
    return { docs: rows.map(serDoc), total, page, pageSize };
  }

  async listReturns() {
    const rows = await this.prisma.salesReturn.findMany({
      where: { status: { not: 'DELETED' } },
      include: SRET_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(serDoc);
  }

  async getReturn(id: string) {
    const row = await this.prisma.salesReturn.findUnique({ where: { id }, include: SRET_INCLUDE });
    if (!row) throw notFound('Sales return');
    return serDoc(row);
  }

  async createReturn(actorId: string, dto: CreateSalesReturnDto, editId?: string) {
    const co = await this.readyCompany();
    const created = await this.prisma.$transaction(async (tx) => {
      if (editId) {
        // Editing a draft: take its old lines away first, so the checks below do not count them twice.
        const cur = await tx.salesReturn.findUnique({ where: { id: editId } });
        if (!cur) throw notFound('Sales return');
        if (cur.status !== 'DRAFT') throw conflict('Only a draft can be edited');
        await tx.salesReturnItem.deleteMany({ where: { salesReturnId: editId } });
      }
      const dln = await tx.deliveryNote.findUnique({
        where: { id: dto.deliveryNoteId },
        include: { items: true },
      });
      if (!dln) throw notFound('Delivery note');
      if (dln.status !== 'SUBMITTED')
        throw conflict('Delivery note must be SUBMITTED before returning');
      assertNotBefore(
        dto.returnDate,
        dln.deliveryDate,
        `Return date ${dto.returnDate} is before the delivery date ${dln.deliveryDate.toISOString().slice(0, 10)}`,
      );

      const lines = [];
      const takenNow = new Map<string, number>();
      for (const reqLine of dto.items) {
        const dlnItem = dln.items.find((x) => x.id === reqLine.dlnItemId);
        if (!dlnItem) throw notFound('Delivery note line');
        // Other draft returns on this line will take their share when submitted: count them now,
        // so a second draft that cannot be submitted is refused at save.
        const drafts = await tx.salesReturnItem.aggregate({
          _sum: { qty: true },
          where: { dlnItemId: dlnItem.id, salesReturn: { status: 'DRAFT' } },
        });
        const draftNotes = await tx.creditNoteItem.aggregate({
          _sum: { goodsBackQty: true },
          where: { siItem: { dlnItemId: dlnItem.id }, creditNote: { status: 'DRAFT' } },
        });
        const draftQty =
          Number(drafts._sum.qty ?? 0) +
          Number(draftNotes._sum.goodsBackQty ?? 0) +
          (takenNow.get(dlnItem.id) ?? 0);
        // Goods that are already invoiced come back through a credit note (tick the goods on it), not a return.
        const avail = Number(dlnItem.qty) - Number(dlnItem.returnedQty) - Number(dlnItem.billedQty) - draftQty;
        if (reqLine.qty > avail && Number(dlnItem.billedQty) > 0 && reqLine.qty <= avail + Number(dlnItem.billedQty)) {
          throw invalid(
            `Only ${Math.max(0, avail)} of this line can still be returned: the rest is already invoiced. Raise a credit note and tick the goods on it instead`,
          );
        }
        if (reqLine.qty > avail) {
          throw invalid(
            draftQty > 0
              ? `Return qty (${reqLine.qty}) exceeds what is left to return (${Math.max(0, avail)}); other draft returns already cover ${draftQty}`
              : `Return qty (${reqLine.qty}) exceeds available delivered qty (${avail})`,
          );
        }
        takenNow.set(dlnItem.id, (takenNow.get(dlnItem.id) ?? 0) + reqLine.qty);
        const rate = Number(dlnItem.rate);
        lines.push({
          dlnItemId: dlnItem.id,
          itemId: dlnItem.itemId,
          uomId: dlnItem.uomId,
          qty: reqLine.qty,
          rate,
          amount: round2(reqLine.qty * rate),
          lotNumber: dlnItem.lotNumber,
        });
      }
      const totalAmount = lines.reduce((s, l) => s + l.amount, 0);
      await assertBooksOpen(tx, co.id, dto.returnDate, 'Sales return');
      assertNotFuture(dto.returnDate, 'Sales return');
      const code = editId
        ? (await tx.salesReturn.findUniqueOrThrow({ where: { id: editId } })).code
        : await nextDocCode(tx, co.id, 'SRET');
      const args = {
        data: {
          companyId: co.id,
          code,
          deliveryNoteId: dln.id,
          customerId: dln.customerId,
          returnDate: new Date(dto.returnDate),
          reason: dto.reason ?? null,
          totalAmount,
          ...(editId ? {} : { createdById: actorId }),
          items: { create: lines },
        },
        include: SRET_INCLUDE,
      };
      return editId
        ? tx.salesReturn.update({ where: { id: editId }, ...args })
        : tx.salesReturn.create(args);
    });
    return serDoc(created);
  }
  /** Saves a draft again with new values (same number). Only a draft can be edited. */
  async updateReturn(actorId: string, id: string, dto: CreateSalesReturnDto) {
    return this.createReturn(actorId, dto, id);
  }

  async submitReturn(id: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const ret = await tx.salesReturn.findUnique({
        where: { id },
        include: { items: true, deliveryNote: true },
      });
      if (!ret) throw notFound('Sales return');
      if (ret.status !== 'DRAFT') throw conflict('Only DRAFT sales returns can be submitted');
      // the books may have been locked since the draft was saved
      await assertBooksOpen(tx, ret.companyId, ret.returnDate, 'Sales return');

      for (const line of ret.items) {
        // Atomic increment first, then check: two returns submitted at once cannot both pass.
        const dlnItem = await tx.deliveryNoteItem.update({
          where: { id: line.dlnItemId },
          data: { returnedQty: { increment: line.qty } },
        });
        if (Number(dlnItem.returnedQty) > Number(dlnItem.qty)) {
          throw conflict('Return qty exceeds remaining qty on delivery line');
        }
        await tx.stockLedgerEntry.create({
          data: {
            companyId: ret.companyId,
            itemId: line.itemId,
            warehouseId: ret.deliveryNote.warehouseId,
            uomId: line.uomId,
            lotNumber: line.lotNumber ?? '',
            voucherType: 'SALES_RETURN',
            voucherId: ret.id,
            qtyDelta: Number(line.qty),
            rate: line.rate,
            postingDate: ret.returnDate,
          },
        });
      }
      return tx.salesReturn.update({
        where: { id },
        data: { status: 'SUBMITTED' },
        include: SRET_INCLUDE,
      });
    });
    return serDoc(updated);
  }

  /**
   * Deletes a sales return draft. It lives only in this system and a draft holds no stock or quantity, so
   * the row is kept as DELETED (number and who/when stay) and hidden from lists.
   */
  async deleteReturn(actorId: string, id: string) {
    const row = await this.prisma.salesReturn.findUnique({ where: { id } });
    if (!row) throw notFound('Sales return');
    if (row.status !== 'DRAFT')
      throw conflict('Only a draft can be deleted. Cancel a submitted sales return instead.');
    await this.prisma.salesReturn.update({
      where: { id },
      data: { status: 'DELETED', deletedAt: new Date(), deletedById: actorId },
    });
    return { id, code: row.code, status: 'DELETED' as const };
  }

  /** Cancels a sales return: the returned goods leave stock again (they must still be there). */
  async cancelReturn(actorId: string, id: string, reason: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const ret = await tx.salesReturn.findUnique({ where: { id }, include: { items: true } });
      if (!ret) throw notFound('Sales return');
      if (ret.status === 'CANCELLED') throw conflict('Sales return is already cancelled');
      if (ret.status === 'SUBMITTED') {
        await assertBooksOpen(tx, ret.companyId, ret.returnDate, 'Sales return');
        const settings = await tx.companySettings.findUnique({
          where: { companyId: ret.companyId },
        });
        await reverseStock(tx, 'SALES_RETURN', id, Boolean(settings?.negativeStockAllowed));
        for (const line of ret.items) {
          await tx.deliveryNoteItem.update({
            where: { id: line.dlnItemId },
            data: { returnedQty: { decrement: line.qty } },
          });
        }
      }
      return tx.salesReturn.update({
        where: { id },
        data: { status: 'CANCELLED', ...cancelStamp(actorId, reason) },
        include: SRET_INCLUDE,
      });
    });
    return serDoc(updated);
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

  private async requireActiveCustomer(tx: Tx, id: string) {
    const c = await tx.customer.findUnique({ where: { id } });
    if (!c) throw notFound('Customer');
    if (!c.isActive) throw conflict(`Customer "${c.name}" is disabled`);
    requireInAccounting('Customer', c);
    return c;
  }

  private async requireActiveWarehouse(tx: Tx, id: string) {
    const w = await tx.masterListEntry.findUnique({ where: { id } });
    if (!w || w.listType !== 'WAREHOUSE') throw notFound('Warehouse');
    if (!w.isActive) throw conflict(`Warehouse "${w.name}" is disabled`);
    return w;
  }

  /** Filter: deliveries linked to an order, by the header or through any of their lines. */
  private async deliveriesOfOrder(db: Tx | PrismaService, orderId: string) {
    const lines = await db.salesOrderItem.findMany({
      where: { salesOrderId: orderId },
      select: { id: true },
    });
    return {
      OR: [
        { salesOrderId: orderId },
        { items: { some: { soItemId: { in: lines.map((x) => x.id) } } } },
      ],
    };
  }

  /** Every order a delivery touches: its header order plus the orders of its lines. */
  private async ordersTouched(
    tx: Tx,
    dln: { salesOrderId: string | null; items: { soItemId: string | null }[] },
  ) {
    const ids = new Set<string>();
    if (dln.salesOrderId) ids.add(dln.salesOrderId);
    const lineIds = dln.items.map((x) => x.soItemId).filter((x): x is string => Boolean(x));
    if (lineIds.length) {
      const rows = await tx.salesOrderItem.findMany({
        where: { id: { in: lineIds } },
        select: { salesOrderId: true },
      });
      for (const r of rows) ids.add(r.salesOrderId);
    }
    return [...ids];
  }

  /** Delivery lines must belong to the chosen sales order and fit its pending qty (other drafts count). */
  private async checkAgainstOrder(tx: Tx, dto: CreateDeliveryNoteDto, tolerancePercent: number) {
    const taken = new Map<string, number>();
    for (const l of dto.items) {
      if (!l.soItemId) {
        if (dto.salesOrderId)
          throw invalid('Every line of a delivery against a sales order must pick an order line');
        continue;
      }
      const soLine = await tx.salesOrderItem.findUnique({ where: { id: l.soItemId } });
      if (!soLine) throw notFound('Sales order line');
      // Without a header order, lines may come from several orders of the same customer.
      if (dto.salesOrderId && soLine.salesOrderId !== dto.salesOrderId) {
        throw invalid('Line does not belong to the chosen sales order');
      }
      const lineOrder = await tx.salesOrder.findUnique({ where: { id: soLine.salesOrderId } });
      if (!lineOrder) throw notFound('Sales order');
      assertNotBefore(
        dto.deliveryDate,
        lineOrder.orderDate,
        `Delivery date ${dto.deliveryDate} is before the date of sales order ${lineOrder.code} (${lineOrder.orderDate.toISOString().slice(0, 10)})`,
      );
      if (lineOrder.customerId !== dto.customerId)
        throw invalid('Sales order belongs to a different customer');
      if (lineOrder.status !== 'SUBMITTED' && lineOrder.status !== 'PARTIALLY_DELIVERED') {
        throw conflict(`Sales order ${lineOrder.code} must be SUBMITTED before delivering`);
      }
      if (soLine.itemId !== l.itemId)
        throw invalid('Delivery line item differs from the order line item');
      if (soLine.uomId !== l.uomId)
        throw invalid('Delivery line unit differs from the order line unit');
      const drafts = await tx.deliveryNoteItem.aggregate({
        _sum: { qty: true },
        where: { soItemId: l.soItemId, deliveryNote: { status: 'DRAFT' } },
      });
      const sameRequest = taken.get(l.soItemId) ?? 0;
      const byInvoice = await directlyBilledQty(tx, 'sales', l.soItemId);
      const problem = receiptQtyProblem({
        requested: l.qty,
        ordered: Number(soLine.qty),
        alreadyTaken:
          Number(soLine.deliveredQty) + Number(drafts._sum.qty ?? 0) + sameRequest + byInvoice,
        tolerancePercent,
        verb: 'Delivering',
      });
      if (problem)
        throw invalid(
          byInvoice > 0
            ? alreadyCountedMessage(
                'sales',
                byInvoice,
                Number(soLine.qty) - Number(soLine.deliveredQty) - Number(drafts._sum.qty ?? 0) - sameRequest - byInvoice,
              )
            : problem,
        );
      taken.set(l.soItemId, sameRequest + l.qty);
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

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function serDoc<T extends { totalAmount: Prisma.Decimal }>(d: T) {
  return { ...d, totalAmount: Number(d.totalAmount) };
}

function cancelStamp(actorId: string, reason: string) {
  return { cancelledAt: new Date(), cancelledById: actorId, cancelReason: reason };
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
