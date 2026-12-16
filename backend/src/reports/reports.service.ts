import { HttpStatus, Injectable } from '@nestjs/common';
import { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import type { RequestContext } from '../auth/auth.service.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  DateRangeQuery,
  GeneralLedgerQuery,
  PartyOutstandingQuery,
  StockSummaryQuery,
} from './dto/reports.dto.js';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: AccountingEngineClient,
  ) {}

  async purchaseRegister(q: DateRangeQuery) {
    const dateFilter = dateRange(q.fromDate, q.toDate);
    const [invoices, debitNotes] = await Promise.all([
      this.prisma.purchaseInvoice.findMany({
        where: { status: 'SUBMITTED', ...(dateFilter ? { postingDate: dateFilter } : {}) },
        include: { supplier: { select: { id: true, code: true, name: true, gstin: true } } },
        orderBy: [{ postingDate: 'desc' }, { code: 'desc' }],
      }),
      this.prisma.debitNote.findMany({
        where: { status: 'SUBMITTED', ...(dateFilter ? { postingDate: dateFilter } : {}) },
        include: { supplier: { select: { id: true, code: true, name: true, gstin: true } } },
        orderBy: [{ postingDate: 'desc' }, { code: 'desc' }],
      }),
    ]);

    const invTotal = round2(invoices.reduce((s, x) => s + Number(x.totalAmount), 0));
    const dnTotal = round2(debitNotes.reduce((s, x) => s + Number(x.totalAmount), 0));
    return {
      summary: {
        invoiceCount: invoices.length,
        debitNoteCount: debitNotes.length,
        grossPurchases: invTotal,
        debitNotesTotal: dnTotal,
        netPurchases: round2(invTotal - dnTotal),
      },
      invoices: invoices.map((i) => ({
        id: i.id,
        code: i.code,
        billNo: i.billNo,
        postingDate: i.postingDate.toISOString().slice(0, 10),
        supplier: i.supplier,
        subtotal: Number(i.subtotal),
        cgstAmount: Number(i.cgstAmount),
        sgstAmount: Number(i.sgstAmount),
        igstAmount: Number(i.igstAmount),
        tdsAmount: Number(i.tdsAmount),
        totalAmount: Number(i.totalAmount),
        outstandingAmount: Number(i.outstandingAmount),
      })),
      debitNotes: debitNotes.map((d) => ({
        id: d.id,
        code: d.code,
        postingDate: d.postingDate.toISOString().slice(0, 10),
        supplier: d.supplier,
        subtotal: Number(d.subtotal),
        cgstAmount: Number(d.cgstAmount),
        sgstAmount: Number(d.sgstAmount),
        igstAmount: Number(d.igstAmount),
        totalAmount: Number(d.totalAmount),
      })),
    };
  }

  async salesRegister(q: DateRangeQuery) {
    const dateFilter = dateRange(q.fromDate, q.toDate);
    const [invoices, creditNotes] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where: { status: 'SUBMITTED', ...(dateFilter ? { postingDate: dateFilter } : {}) },
        include: { customer: { select: { id: true, code: true, name: true, gstin: true } } },
        orderBy: [{ postingDate: 'desc' }, { code: 'desc' }],
      }),
      this.prisma.creditNote.findMany({
        where: { status: 'SUBMITTED', ...(dateFilter ? { postingDate: dateFilter } : {}) },
        include: { customer: { select: { id: true, code: true, name: true, gstin: true } } },
        orderBy: [{ postingDate: 'desc' }, { code: 'desc' }],
      }),
    ]);

    const invTotal = round2(invoices.reduce((s, x) => s + Number(x.totalAmount), 0));
    const cnTotal = round2(creditNotes.reduce((s, x) => s + Number(x.totalAmount), 0));
    return {
      summary: {
        invoiceCount: invoices.length,
        creditNoteCount: creditNotes.length,
        grossSales: invTotal,
        creditNotesTotal: cnTotal,
        netSales: round2(invTotal - cnTotal),
      },
      invoices: invoices.map((i) => ({
        id: i.id,
        code: i.code,
        postingDate: i.postingDate.toISOString().slice(0, 10),
        customer: i.customer,
        subtotal: Number(i.subtotal),
        cgstAmount: Number(i.cgstAmount),
        sgstAmount: Number(i.sgstAmount),
        igstAmount: Number(i.igstAmount),
        totalAmount: Number(i.totalAmount),
        outstandingAmount: Number(i.outstandingAmount),
      })),
      creditNotes: creditNotes.map((c) => ({
        id: c.id,
        code: c.code,
        postingDate: c.postingDate.toISOString().slice(0, 10),
        customer: c.customer,
        subtotal: Number(c.subtotal),
        cgstAmount: Number(c.cgstAmount),
        sgstAmount: Number(c.sgstAmount),
        igstAmount: Number(c.igstAmount),
        totalAmount: Number(c.totalAmount),
      })),
    };
  }

  async partyOutstanding(q: PartyOutstandingQuery) {
    const receivables =
      q.partyType === 'SUPPLIER'
        ? []
        : await this.prisma.salesInvoice.findMany({
            where: { status: 'SUBMITTED', outstandingAmount: { gt: 0 } },
            include: { customer: { select: { id: true, code: true, name: true } } },
            orderBy: { postingDate: 'asc' },
          });

    const payables =
      q.partyType === 'CUSTOMER'
        ? []
        : await this.prisma.purchaseInvoice.findMany({
            where: { status: 'SUBMITTED', outstandingAmount: { gt: 0 } },
            include: { supplier: { select: { id: true, code: true, name: true } } },
            orderBy: { postingDate: 'asc' },
          });

    return {
      totalReceivable: round2(receivables.reduce((s, x) => s + Number(x.outstandingAmount), 0)),
      totalPayable: round2(payables.reduce((s, x) => s + Number(x.outstandingAmount), 0)),
      receivables: receivables.map((r) => ({
        invoiceId: r.id,
        code: r.code,
        postingDate: r.postingDate.toISOString().slice(0, 10),
        customer: r.customer,
        totalAmount: Number(r.totalAmount),
        paidAmount: Number(r.paidAmount),
        outstandingAmount: Number(r.outstandingAmount),
      })),
      payables: payables.map((p) => ({
        invoiceId: p.id,
        code: p.code,
        billNo: p.billNo,
        postingDate: p.postingDate.toISOString().slice(0, 10),
        supplier: p.supplier,
        totalAmount: Number(p.totalAmount),
        paidAmount: Number(p.paidAmount),
        outstandingAmount: Number(p.outstandingAmount),
      })),
    };
  }

  async stockSummary(q: StockSummaryQuery) {
    const groups = await this.prisma.stockLedgerEntry.groupBy({
      by: ['itemId', 'warehouseId', 'uomId', 'lotNumber'],
      where: {
        ...(q.itemId ? { itemId: q.itemId } : {}),
        ...(q.warehouseId ? { warehouseId: q.warehouseId } : {}),
      },
      _sum: { qtyDelta: true },
    });

    const itemIds = [...new Set(groups.map((g) => g.itemId))];
    const listIds = [...new Set(groups.flatMap((g) => [g.warehouseId, g.uomId]))];
    const [items, lists] = await Promise.all([
      this.prisma.item.findMany({
        where: { id: { in: itemIds } },
        select: { id: true, itemCode: true, itemName: true },
      }),
      this.prisma.masterListEntry.findMany({
        where: { id: { in: listIds } },
        select: { id: true, name: true },
      }),
    ]);
    const itemMap = new Map(items.map((i) => [i.id, i]));
    const listMap = new Map(lists.map((l) => [l.id, l.name]));

    return groups.map((g) => ({
      item: itemMap.get(g.itemId) ?? { id: g.itemId, itemCode: '-', itemName: '-' },
      warehouse: { id: g.warehouseId, name: listMap.get(g.warehouseId) ?? '-' },
      uom: { id: g.uomId, name: listMap.get(g.uomId) ?? '-' },
      lotNumber: g.lotNumber || null,
      qty: Number(g._sum.qtyDelta ?? 0),
    }));
  }

  async gstr1(q: DateRangeQuery) {
    const dateFilter = dateRange(q.fromDate, q.toDate);
    const [salesInvoices, creditNotes] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where: { status: 'SUBMITTED', ...(dateFilter ? { postingDate: dateFilter } : {}) },
        include: {
          customer: { select: { id: true, code: true, name: true, gstCategory: true, gstin: true } },
          items: { include: { item: { include: { hsnCode: true } } } },
        },
        orderBy: { postingDate: 'asc' },
      }),
      this.prisma.creditNote.findMany({
        where: { status: 'SUBMITTED', ...(dateFilter ? { postingDate: dateFilter } : {}) },
        include: {
          customer: { select: { id: true, code: true, name: true, gstCategory: true, gstin: true } },
          salesInvoice: { select: { code: true, postingDate: true } },
          items: { include: { item: { include: { hsnCode: true } } } },
        },
        orderBy: { postingDate: 'asc' },
      }),
    ]);

    const b2b = salesInvoices
      .filter((s) => !!s.customer.gstin)
      .map((s) => ({
        code: s.code,
        postingDate: s.postingDate.toISOString().slice(0, 10),
        customerName: s.customer.name,
        gstin: s.customer.gstin,
        taxableValue: Number(s.subtotal),
        cgst: Number(s.cgstAmount),
        sgst: Number(s.sgstAmount),
        igst: Number(s.igstAmount),
        invoiceValue: Number(s.totalAmount),
      }));

    const b2c = salesInvoices
      .filter((s) => !s.customer.gstin)
      .map((s) => ({
        code: s.code,
        postingDate: s.postingDate.toISOString().slice(0, 10),
        customerName: s.customer.name,
        taxableValue: Number(s.subtotal),
        cgst: Number(s.cgstAmount),
        sgst: Number(s.sgstAmount),
        igst: Number(s.igstAmount),
        invoiceValue: Number(s.totalAmount),
      }));

    const cdnr = creditNotes.map((c) => ({
      code: c.code,
      postingDate: c.postingDate.toISOString().slice(0, 10),
      againstInvoice: c.salesInvoice.code,
      customerName: c.customer.name,
      gstin: c.customer.gstin,
      taxableValue: Number(c.subtotal),
      cgst: Number(c.cgstAmount),
      sgst: Number(c.sgstAmount),
      igst: Number(c.igstAmount),
      noteValue: Number(c.totalAmount),
    }));

    const hsn = await this.hsnSummary(q);
    return {
      b2b,
      b2c,
      cdnr,
      hsnSummary: hsn.outward,
    };
  }

  async gstr3b(q: DateRangeQuery) {
    const dateFilter = dateRange(q.fromDate, q.toDate);
    const [salesInvoices, creditNotes, purchaseInvoices, debitNotes] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where: { status: 'SUBMITTED', ...(dateFilter ? { postingDate: dateFilter } : {}) },
      }),
      this.prisma.creditNote.findMany({
        where: { status: 'SUBMITTED', ...(dateFilter ? { postingDate: dateFilter } : {}) },
      }),
      this.prisma.purchaseInvoice.findMany({
        where: { status: 'SUBMITTED', ...(dateFilter ? { postingDate: dateFilter } : {}) },
        include: { supplier: { select: { reverseCharge: true } } },
      }),
      this.prisma.debitNote.findMany({
        where: { status: 'SUBMITTED', ...(dateFilter ? { postingDate: dateFilter } : {}) },
      }),
    ]);

    const outTaxable = round2(
      salesInvoices.reduce((s, x) => s + Number(x.subtotal), 0) -
        creditNotes.reduce((s, x) => s + Number(x.subtotal), 0),
    );
    const outCgst = round2(
      salesInvoices.reduce((s, x) => s + Number(x.cgstAmount), 0) -
        creditNotes.reduce((s, x) => s + Number(x.cgstAmount), 0),
    );
    const outSgst = round2(
      salesInvoices.reduce((s, x) => s + Number(x.sgstAmount), 0) -
        creditNotes.reduce((s, x) => s + Number(x.sgstAmount), 0),
    );
    const outIgst = round2(
      salesInvoices.reduce((s, x) => s + Number(x.igstAmount), 0) -
        creditNotes.reduce((s, x) => s + Number(x.igstAmount), 0),
    );

    const itcCgst = round2(
      purchaseInvoices.reduce((s, x) => s + Number(x.cgstAmount), 0) -
        debitNotes.reduce((s, x) => s + Number(x.cgstAmount), 0),
    );
    const itcSgst = round2(
      purchaseInvoices.reduce((s, x) => s + Number(x.sgstAmount), 0) -
        debitNotes.reduce((s, x) => s + Number(x.sgstAmount), 0),
    );
    const itcIgst = round2(
      purchaseInvoices.reduce((s, x) => s + Number(x.igstAmount), 0) -
        debitNotes.reduce((s, x) => s + Number(x.igstAmount), 0),
    );

    const rcmPurchases = purchaseInvoices.filter((p) => p.supplier.reverseCharge);
    const rcmTaxable = round2(rcmPurchases.reduce((s, x) => s + Number(x.subtotal), 0));

    return {
      outwardSupplies: { taxableValue: outTaxable, cgst: outCgst, sgst: outSgst, igst: outIgst },
      eligibleItc: { cgst: itcCgst, sgst: itcSgst, igst: itcIgst },
      inwardReverseCharge: { taxableValue: rcmTaxable, count: rcmPurchases.length },
      netTaxPayable: {
        cgst: round2(outCgst - itcCgst),
        sgst: round2(outSgst - itcSgst),
        igst: round2(outIgst - itcIgst),
        total: round2(outCgst + outSgst + outIgst - (itcCgst + itcSgst + itcIgst)),
      },
    };
  }

  async hsnSummary(q: DateRangeQuery) {
    const dateFilter = dateRange(q.fromDate, q.toDate);
    const [siLines, piLines] = await Promise.all([
      this.prisma.salesInvoiceItem.findMany({
        where: { salesInvoice: { status: 'SUBMITTED', ...(dateFilter ? { postingDate: dateFilter } : {}) } },
        include: { item: { include: { hsnCode: true } }, uom: true },
      }),
      this.prisma.purchaseInvoiceItem.findMany({
        where: { purchaseInvoice: { status: 'SUBMITTED', ...(dateFilter ? { postingDate: dateFilter } : {}) } },
        include: { item: { include: { hsnCode: true } }, uom: true },
      }),
    ]);

    return {
      outward: aggregateHsn(siLines),
      inward: aggregateHsn(piLines),
    };
  }

  async erpFinancialReport(
    kind: 'trial-balance' | 'profit-and-loss' | 'balance-sheet' | 'general-ledger',
    q: GeneralLedgerQuery,
    ctx: RequestContext,
  ) {
    const co = await this.readyCompany();
    const { fromDate, toDate } = defaultFyRange(q.fromDate, q.toDate);
    const qs = new URLSearchParams({ fromDate, toDate });
    if (q.partyType) qs.set('partyType', q.partyType);
    if (q.party) qs.set('party', q.party);
    return this.engine.request(
      'GET',
      `/reports/accounting/${kind}?${qs.toString()}`,
      { correlationId: ctx.correlationId ?? `rpt-${kind}`, tenantId: co.id },
    );
  }

  private async readyCompany() {
    const company = await this.prisma.company.findFirst();
    if (!company) throw new AppError(ErrorCode.NOT_FOUND, 'Company (none set up yet) not found', HttpStatus.NOT_FOUND);
    if (!company.accountingReadyAt) {
      throw new AppError(
        ErrorCode.CONFLICT_STATE,
        'The company is not ready in accounting yet: wait for its sync to succeed',
        HttpStatus.CONFLICT,
      );
    }
    return company;
  }
}

function aggregateHsn(
  lines: {
    qty: unknown;
    amount: unknown;
    cgstAmount: unknown;
    sgstAmount: unknown;
    igstAmount: unknown;
    item: { hsnCode: { code: string; description: string } };
    uom: { name: string };
  }[],
) {
  const map = new Map<
    string,
    { hsnCode: string; description: string; uom: string; totalQty: number; taxableValue: number; cgst: number; sgst: number; igst: number }
  >();
  for (const l of lines) {
    const code = l.item.hsnCode.code;
    const key = `${code}:${l.uom.name}`;
    const cur = map.get(key) ?? {
      hsnCode: code,
      description: l.item.hsnCode.description,
      uom: l.uom.name,
      totalQty: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
    };
    cur.totalQty = round3(cur.totalQty + Number(l.qty));
    cur.taxableValue = round2(cur.taxableValue + Number(l.amount));
    cur.cgst = round2(cur.cgst + Number(l.cgstAmount));
    cur.sgst = round2(cur.sgst + Number(l.sgstAmount));
    cur.igst = round2(cur.igst + Number(l.igstAmount));
    map.set(key, cur);
  }
  return [...map.values()];
}

function dateRange(fromDate?: string, toDate?: string) {
  if (!fromDate && !toDate) return undefined;
  return {
    ...(fromDate ? { gte: new Date(fromDate) } : {}),
    ...(toDate ? { lte: new Date(toDate) } : {}),
  };
}

function defaultFyRange(fromDate?: string, toDate?: string) {
  const now = new Date();
  const fyStartYear = now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return {
    fromDate: fromDate ?? `${fyStartYear}-04-01`,
    toDate: toDate ?? `${fyStartYear + 1}-03-31`,
  };
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}
