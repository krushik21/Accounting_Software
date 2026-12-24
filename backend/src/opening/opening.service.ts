import { HttpStatus, Injectable } from '@nestjs/common';
import type { RequestContext } from '../auth/auth.service.js';
import { assertBooksOpen } from '../common/books-lock.js';
import { assertNotFuture } from '../common/date-order.js';
import { nextDocCode } from '../common/doc-number.js';
import { DryRun, type SaveOptions } from '../common/dry-run.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { requireInAccounting } from '../common/party/party-ready.js';
import { selectedCompany } from '../common/company-context.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PURCHASE_INVOICE_ENTITY, PURCHASE_UPSERT } from '../purchase/purchase-sync.handler.js';
import { SALES_INVOICE_ENTITY, SALES_UPSERT } from '../sales/sales-sync.handler.js';
import { OutboxService } from '../sync/outbox.service.js';
import { SyncWorkerService } from '../sync/sync-worker.service.js';
import type { OpeningCashBankDto, OpeningPayableDto, OpeningReceivableDto } from './dto/opening.dto.js';
import { OPENING_BALANCE_ENTITY, OPENING_UPSERT } from './opening-sync.handler.js';

const conflict = (m: string) => new AppError(ErrorCode.CONFLICT_STATE, m, HttpStatus.CONFLICT);
const notFound = (m: string) => new AppError(ErrorCode.NOT_FOUND, `${m} not found`, HttpStatus.NOT_FOUND);
const invalid = (m: string) => new AppError(ErrorCode.VALIDATION_FAILED, m, HttpStatus.BAD_REQUEST);

const day = (d: Date) => d.toISOString().slice(0, 10);
const NOT_CANCELLED = { notIn: ['CANCELLED' as const, 'DELETED' as const] };

/** What a company brings with it from its old books: unpaid bills, and cash and bank balances. */
@Injectable()
export class OpeningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly worker: SyncWorkerService,
  ) {}

  async list() {
    const bill = { status: NOT_CANCELLED, isOpening: true };
    const [sales, purchases, cash] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where: bill,
        include: { customer: { select: { name: true } } },
        orderBy: [{ postingDate: 'asc' }, { code: 'asc' }],
      }),
      this.prisma.purchaseInvoice.findMany({
        where: bill,
        include: { supplier: { select: { name: true } } },
        orderBy: [{ postingDate: 'asc' }, { code: 'asc' }],
      }),
      this.prisma.openingBalance.findMany({
        where: { status: NOT_CANCELLED },
        include: { bankAccount: { select: { accountName: true } } },
        orderBy: { code: 'asc' },
      }),
    ]);
    const serBill = (
      d: (typeof sales)[number] | (typeof purchases)[number],
      party: string,
      billNo: string,
    ) => ({
      id: d.id,
      code: d.code,
      party,
      billNo,
      billDate: day(d.postingDate),
      dueDate: day(d.dueDate ?? d.postingDate),
      amount: Number(d.totalAmount),
      outstanding: Number(d.outstandingAmount),
      syncStatus: d.syncStatus,
      syncError: d.syncError,
    });
    return {
      receivables: sales.map((d) => serBill(d, d.customer.name, d.oldBillNo ?? '')),
      payables: purchases.map((d) => serBill(d, d.supplier.name, d.billNo)),
      cashBank: cash.map((d) => ({
        id: d.id,
        code: d.code,
        account: d.bankAccount?.accountName ?? 'Cash',
        amount: Number(d.amount),
        asOnDate: day(d.asOnDate),
        syncStatus: d.syncStatus,
        syncError: d.syncError,
      })),
    };
  }

  async addReceivable(actorId: string, dto: OpeningReceivableDto, ctx: RequestContext, opts: SaveOptions = {}) {
    const co = await this.company();
    const made = await this.prisma.$transaction(async (tx) => {
      const cust = await tx.customer.findUnique({ where: { id: dto.customerId } });
      if (!cust) throw notFound('Customer');
      if (!cust.isActive) throw conflict(`Customer "${cust.name}" is disabled`);
      requireInAccounting('Customer', cust);
      const dates = await this.checkDates(tx, co.id, dto, 'Opening bill');
      const same = await tx.salesInvoice.findFirst({
        where: { customerId: cust.id, oldBillNo: dto.billNo.trim(), status: NOT_CANCELLED },
      });
      if (same) throw conflict(`Bill "${dto.billNo}" of "${cust.name}" is already entered (${same.code})`);
      await tx.customer.update({ where: { id: cust.id }, data: { isUsed: true } });
      const inv = await tx.salesInvoice.create({
        data: {
          companyId: co.id,
          code: await nextDocCode(tx, co.id, 'SINV'),
          customerId: cust.id,
          ...this.billData(dto, dates, actorId),
          oldBillNo: dto.billNo.trim(),
        },
      });
      await this.enqueue(tx, co.id, SALES_INVOICE_ENTITY, SALES_UPSERT, inv.id, actorId, ctx);
      if (opts.dryRun) throw new DryRun();
      return inv;
    });
    this.worker.nudge();
    return { id: made.id, code: made.code };
  }

  async addPayable(actorId: string, dto: OpeningPayableDto, ctx: RequestContext, opts: SaveOptions = {}) {
    const co = await this.company();
    const made = await this.prisma.$transaction(async (tx) => {
      const sup = await tx.supplier.findUnique({ where: { id: dto.supplierId } });
      if (!sup) throw notFound('Supplier');
      if (!sup.isActive) throw conflict(`Supplier "${sup.name}" is disabled`);
      requireInAccounting('Supplier', sup);
      const dates = await this.checkDates(tx, co.id, dto, 'Opening bill');
      const same = await tx.purchaseInvoice.findFirst({
        where: { supplierId: sup.id, billNo: dto.billNo.trim(), status: NOT_CANCELLED },
      });
      if (same) throw conflict(`Supplier bill number "${dto.billNo}" already exists for "${sup.name}"`);
      await tx.supplier.update({ where: { id: sup.id }, data: { isUsed: true } });
      const inv = await tx.purchaseInvoice.create({
        data: {
          companyId: co.id,
          code: await nextDocCode(tx, co.id, 'PINV'),
          supplierId: sup.id,
          ...this.billData(dto, dates, actorId),
          billNo: dto.billNo.trim(),
          billDate: dates.bill,
        },
      });
      await this.enqueue(tx, co.id, PURCHASE_INVOICE_ENTITY, PURCHASE_UPSERT, inv.id, actorId, ctx);
      if (opts.dryRun) throw new DryRun();
      return inv;
    });
    this.worker.nudge();
    return { id: made.id, code: made.code };
  }

  async addCashBank(actorId: string, dto: OpeningCashBankDto, ctx: RequestContext) {
    const co = await this.company();
    const made = await this.prisma.$transaction(async (tx) => {
      const bankAccountId = dto.bankAccountId ?? null;
      let account = 'Cash';
      if (bankAccountId) {
        const bank = await tx.companyBankAccount.findFirst({ where: { id: bankAccountId } });
        if (!bank) throw notFound('Bank account');
        if (!bank.erpLedger) throw conflict(`Bank account "${bank.accountName}" is not in accounting yet`);
        account = bank.accountName;
      } else if (dto.amount < 0) {
        throw invalid('Cash in hand cannot be negative');
      }
      assertNotFuture(dto.asOnDate, 'Opening balance');
      await assertBooksOpen(tx, co.id, dto.asOnDate, 'Opening balance');
      const same = await tx.openingBalance.findFirst({ where: { bankAccountId, status: NOT_CANCELLED } });
      if (same) throw conflict(`${account} already has an opening balance (${same.code}): cancel it first`);
      const row = await tx.openingBalance.create({
        data: {
          companyId: co.id,
          code: await nextDocCode(tx, co.id, 'OB'),
          bankAccountId,
          amount: dto.amount,
          asOnDate: new Date(dto.asOnDate),
          createdById: actorId,
        },
      });
      await this.enqueue(tx, co.id, OPENING_BALANCE_ENTITY, OPENING_UPSERT, row.id, actorId, ctx);
      return row;
    });
    this.worker.nudge();
    return { id: made.id, code: made.code };
  }

  async cancelCashBank(actorId: string, id: string, ctx: RequestContext) {
    const co = await this.company();
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.openingBalance.findFirst({ where: { id } });
      if (!row) throw notFound('Opening balance');
      if (row.status === 'CANCELLED') throw conflict('It is already cancelled');
      await assertBooksOpen(tx, co.id, row.asOnDate, 'Opening balance');
      await tx.openingBalance.update({
        where: { id },
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancelledById: actorId, syncStatus: 'PENDING', syncError: null },
      });
      await this.enqueue(tx, co.id, OPENING_BALANCE_ENTITY, OPENING_UPSERT, id, actorId, ctx);
    });
    this.worker.nudge();
    return { id };
  }

  async retryCashBank(id: string) {
    const row = await this.prisma.openingBalance.findFirst({ where: { id } });
    if (!row) throw notFound('Opening balance');
    const retried = await this.prisma.syncJob.updateMany({
      where: { entityType: OPENING_BALANCE_ENTITY, entityId: id, status: 'FAILED' },
      data: { status: 'PENDING', attempts: 0, nextAttemptAt: new Date() },
    });
    if (!retried.count) throw conflict('Nothing to retry: no failed sync for this record');
    await this.prisma.openingBalance.update({ where: { id }, data: { syncStatus: 'PENDING', syncError: null } });
    this.worker.nudge();
    return { id };
  }

  private async checkDates(
    tx: Prisma.TransactionClient,
    companyId: string,
    dto: { billDate: string; dueDate?: string },
    what: string,
  ) {
    assertNotFuture(dto.billDate, what);
    await assertBooksOpen(tx, companyId, dto.billDate, what);
    const bill = new Date(dto.billDate);
    const due = new Date(dto.dueDate || dto.billDate);
    if (due < bill) throw invalid('The due date cannot be before the bill date');
    return { bill, due };
  }

  /** One amount, already posted: an opening bill has no lines and no tax. */
  private billData(dto: { amount: number }, dates: { bill: Date; due: Date }, actorId: string) {
    return {
      isOpening: true,
      postingDate: dates.bill,
      dueDate: dates.due,
      subtotal: dto.amount,
      totalAmount: dto.amount,
      outstandingAmount: dto.amount,
      status: 'SUBMITTED' as const,
      createdById: actorId,
    };
  }

  private enqueue(
    tx: Prisma.TransactionClient,
    companyId: string,
    entityType: string,
    operation: string,
    entityId: string,
    actorId: string,
    ctx: RequestContext,
  ) {
    return this.outbox.enqueue(tx, {
      tenantId: companyId,
      entityType,
      entityId,
      operation,
      payload: {},
      createdById: actorId,
      correlationId: ctx.correlationId,
    });
  }

  private async company() {
    const company = await selectedCompany(this.prisma);
    if (!company) throw notFound('Company (none set up yet)');
    if (!company.accountingReadyAt)
      throw conflict('The company is not ready in accounting yet: wait for its sync to succeed');
    return company;
  }
}
