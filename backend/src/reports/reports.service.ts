import { HttpStatus, Injectable } from '@nestjs/common';
import { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import type { RequestContext } from '../auth/auth.service.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { ageBucket, tdsDepositDueDate, type AgeBucket } from '../common/cancel-rules.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  DateRangeQuery,
  GeneralLedgerQuery,
  AgeingQuery,
  OutstandingPageQuery,
  RegisterQuery,
  StockSummaryQuery,
} from './dto/reports.dto.js';
import type { ErpReportKind } from './dto/reports.dto.js';
import { selectedCompany, selectedCompanyId } from '../common/company-context.js';

/** `skip`/`take` for page `page` of `pageSize`, or nothing when every row is wanted. */
function window(all: boolean | undefined, page = 1, pageSize = 20): { skip?: number; take?: number } {
  return all ? {} : { skip: (page - 1) * pageSize, take: pageSize };
}

interface ErpTable {
  columns: unknown[];
  result: unknown[];
}
/** Report columns that hold the books' name of a document. */
const DOCUMENT_FIELDS = ['voucher_no', 'invoice', 'invoice_no'];

interface RegisterLine {
  invoice_no: string;
  posting_date: string;
  customer_name: string;
  billing_address_gstin?: string;
  invoice_category?: string;
  is_return?: number;
  is_debit_note?: number;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
}
interface HsnReportLine {
  hsn_code: string;
  description: string;
  uom: string;
  quantity: number;
  total_taxable_value: number;
  total_cgst_amount: number;
  total_sgst_amount: number;
  total_igst_amount: number;
}
interface HsnTotal {
  hsnCode: string;
  description: string;
  uom: string;
  totalQty: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
}
type Gst = { cgst: number; sgst: number; igst: number };
interface BooksGstr3b {
  outwardSupplies: Gst & { taxableValue: number };
  eligibleItc: Gst;
  blockedItc: Gst;
  inwardReverseCharge: Gst & { taxableValue: number };
}

/** "2026-12" when the two dates are the first and last day of December 2026. */
function returnMonth(from?: string, to?: string): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const month = (from ?? to ?? today).slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const last = `${month}-${new Date(Date.UTC(y!, m!, 0)).getUTCDate()}`;
  if ((from && from.slice(0, 10) !== `${month}-01`) || (to && to.slice(0, 10) !== last)) {
    throw new AppError(
      ErrorCode.VALIDATION_FAILED,
      'GSTR-3B is a monthly return: pick one whole month',
      HttpStatus.BAD_REQUEST,
    );
  }
  return month;
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: AccountingEngineClient,
  ) {}

  async purchaseRegister(q: RegisterQuery) {
    const dateFilter = dateRange(q.fromDate, q.toDate);
    const sum = {
      where: { status: 'SUBMITTED' as const, ...(dateFilter ? { postingDate: dateFilter } : {}) },
      _sum: { totalAmount: true },
      _count: true,
    } as const;
    const [invoices, debitNotes, invAgg, dnAgg] = await Promise.all([
      this.prisma.purchaseInvoice.findMany({
        where: { status: 'SUBMITTED', isOpening: false, ...(dateFilter ? { postingDate: dateFilter } : {}) },
        include: { supplier: { select: { id: true, code: true, name: true, gstin: true } } },
        orderBy: [{ postingDate: 'desc' }, { code: 'desc' }],
        ...window(q.all, q.page, q.pageSize),
      }),
      this.prisma.debitNote.findMany({
        where: { status: 'SUBMITTED', ...(dateFilter ? { postingDate: dateFilter } : {}) },
        include: { supplier: { select: { id: true, code: true, name: true, gstin: true } } },
        orderBy: [{ postingDate: 'desc' }, { code: 'desc' }],
        ...window(q.all, q.page2, q.pageSize),
      }),
      this.prisma.purchaseInvoice.aggregate({ ...sum, where: { ...sum.where, isOpening: false } }),
      this.prisma.debitNote.aggregate(sum),
    ]);

    const invTotal = round2(Number(invAgg._sum.totalAmount ?? 0));
    const dnTotal = round2(Number(dnAgg._sum.totalAmount ?? 0));
    return {
      page: q.page ?? 1,
      page2: q.page2 ?? 1,
      pageSize: q.pageSize ?? 20,
      invoicesTotal: invAgg._count,
      notesTotal: dnAgg._count,
      summary: {
        invoiceCount: invAgg._count,
        debitNoteCount: dnAgg._count,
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

  async salesRegister(q: RegisterQuery) {
    const dateFilter = dateRange(q.fromDate, q.toDate);
    const sum = {
      where: { status: 'SUBMITTED' as const, ...(dateFilter ? { postingDate: dateFilter } : {}) },
      _sum: { totalAmount: true },
      _count: true,
    } as const;
    const [invoices, creditNotes, invAgg, cnAgg] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where: { status: 'SUBMITTED', isOpening: false, ...(dateFilter ? { postingDate: dateFilter } : {}) },
        include: { customer: { select: { id: true, code: true, name: true, gstin: true } } },
        orderBy: [{ postingDate: 'desc' }, { code: 'desc' }],
        ...window(q.all, q.page, q.pageSize),
      }),
      this.prisma.creditNote.findMany({
        where: { status: 'SUBMITTED', ...(dateFilter ? { postingDate: dateFilter } : {}) },
        include: { customer: { select: { id: true, code: true, name: true, gstin: true } } },
        orderBy: [{ postingDate: 'desc' }, { code: 'desc' }],
        ...window(q.all, q.page2, q.pageSize),
      }),
      this.prisma.salesInvoice.aggregate({ ...sum, where: { ...sum.where, isOpening: false } }),
      this.prisma.creditNote.aggregate(sum),
    ]);

    const invTotal = round2(Number(invAgg._sum.totalAmount ?? 0));
    const cnTotal = round2(Number(cnAgg._sum.totalAmount ?? 0));
    return {
      page: q.page ?? 1,
      page2: q.page2 ?? 1,
      pageSize: q.pageSize ?? 20,
      invoicesTotal: invAgg._count,
      notesTotal: cnAgg._count,
      summary: {
        invoiceCount: invAgg._count,
        creditNoteCount: cnAgg._count,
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

  async partyOutstanding(q: OutstandingPageQuery) {
    const receivables =
      q.partyType === 'SUPPLIER'
        ? []
        : await this.prisma.salesInvoice.findMany({
            where: { status: 'SUBMITTED', outstandingAmount: { gt: 0 } },
            include: { customer: { select: { id: true, code: true, name: true } } },
            orderBy: [{ postingDate: 'asc' }, { code: 'asc' }],
            ...window(q.all, q.page, q.pageSize),
          });

    const payables =
      q.partyType === 'CUSTOMER'
        ? []
        : await this.prisma.purchaseInvoice.findMany({
            where: { status: 'SUBMITTED', outstandingAmount: { gt: 0 } },
            include: { supplier: { select: { id: true, code: true, name: true } } },
            orderBy: [{ postingDate: 'asc' }, { code: 'asc' }],
            ...window(q.all, q.page2, q.pageSize),
          });

    const open = { status: 'SUBMITTED' as const, outstandingAmount: { gt: 0 } };
    const [recvAgg, payAgg] = await Promise.all([
      q.partyType === 'SUPPLIER'
        ? null
        : this.prisma.salesInvoice.aggregate({ where: open, _sum: { outstandingAmount: true as const }, _count: true as const }),
      q.partyType === 'CUSTOMER'
        ? null
        : this.prisma.purchaseInvoice.aggregate({ where: open, _sum: { outstandingAmount: true as const }, _count: true as const }),
    ]);

    const credits = await this.partyCredits(q.partyType);

    return {
      page: q.page ?? 1,
      page2: q.page2 ?? 1,
      pageSize: q.pageSize ?? 20,
      ...credits,
      receivablesCount: recvAgg?._count ?? 0,
      payablesCount: payAgg?._count ?? 0,
      totalReceivable: round2(Number(recvAgg?._sum.outstandingAmount ?? 0)),
      totalPayable: round2(Number(payAgg?._sum.outstandingAmount ?? 0)),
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

  /**
   * Money a party has in credit with us (a customer we owe a refund) or we have with a supplier: a
   * submitted debit / credit note, or a payment, that is more than what the invoice still owed.
   * Worked out from the invoice (paid + notes - what was payable), so it is always current and a
   * cancelled note or payment takes it away again.
   */
  private async partyCredits(partyType?: string) {
    const companyId = selectedCompanyId();
    type Row = { party_id: string; credit: Prisma.Decimal; invoices: bigint };
    const customerRows: Row[] =
      partyType === 'SUPPLIER'
        ? []
        : await this.prisma.$queryRaw<Row[]>`
            SELECT i.customer_id AS party_id,
                   SUM(GREATEST(0, i.paid_amount + COALESCE(n.t, 0) - i.total_amount)) AS credit,
                   COUNT(*) FILTER (WHERE i.paid_amount + COALESCE(n.t, 0) > i.total_amount) AS invoices
            FROM sales_invoices i
            LEFT JOIN (SELECT sales_invoice_id, SUM(total_amount) AS t FROM credit_notes
                       WHERE status::text = 'SUBMITTED' GROUP BY 1) n ON n.sales_invoice_id = i.id
            WHERE i.status::text = 'SUBMITTED' AND (${companyId}::uuid IS NULL OR i.company_id = ${companyId}::uuid)
            GROUP BY i.customer_id
            HAVING SUM(GREATEST(0, i.paid_amount + COALESCE(n.t, 0) - i.total_amount)) > 0`;
    const supplierRows: Row[] =
      partyType === 'CUSTOMER'
        ? []
        : await this.prisma.$queryRaw<Row[]>`
            SELECT i.supplier_id AS party_id,
                   SUM(GREATEST(0, i.paid_amount + COALESCE(n.t, 0) - (i.total_amount - i.tds_amount))) AS credit,
                   COUNT(*) FILTER (WHERE i.paid_amount + COALESCE(n.t, 0) > i.total_amount - i.tds_amount) AS invoices
            FROM purchase_invoices i
            LEFT JOIN (SELECT purchase_invoice_id, SUM(total_amount) AS t FROM debit_notes
                       WHERE status::text = 'SUBMITTED' GROUP BY 1) n ON n.purchase_invoice_id = i.id
            WHERE i.status::text = 'SUBMITTED' AND (${companyId}::uuid IS NULL OR i.company_id = ${companyId}::uuid)
            GROUP BY i.supplier_id
            HAVING SUM(GREATEST(0, i.paid_amount + COALESCE(n.t, 0) - (i.total_amount - i.tds_amount))) > 0`;
    const [customers, suppliers] = await Promise.all([
      this.prisma.customer.findMany({
        where: { id: { in: customerRows.map((r) => r.party_id) } },
        select: { id: true, code: true, name: true },
      }),
      this.prisma.supplier.findMany({
        where: { id: { in: supplierRows.map((r) => r.party_id) } },
        select: { id: true, code: true, name: true },
      }),
    ]);
    const shape = (rows: Row[], parties: { id: string; code: string; name: string }[]) =>
      rows
        .map((r) => ({
          party: parties.find((p) => p.id === r.party_id) ?? null,
          creditAmount: round2(Number(r.credit)),
          invoices: Number(r.invoices),
        }))
        .filter((r) => r.party)
        .sort((a, b) => b.creditAmount - a.creditAmount);
    const customerCredits = shape(customerRows, customers);
    const supplierCredits = shape(supplierRows, suppliers);
    return {
      customerCredits,
      supplierCredits,
      totalCustomerCredit: round2(customerCredits.reduce((s, r) => s + r.creditAmount, 0)),
      totalSupplierCredit: round2(supplierCredits.reduce((s, r) => s + r.creditAmount, 0)),
    };
  }

  /** What is still owed, split by how old the invoice is (days from its date). */
  async ageing(q: AgeingQuery) {
    const asOn = q.asOn ? new Date(q.asOn) : new Date();
    type Row = {
      party: { id: string; code: string; name: string };
      current: number;
      days31to60: number;
      days61to90: number;
      over90: number;
      total: number;
    };
    const fold = (docs: { party: Row['party']; postingDate: Date; outstanding: number }[]) => {
      const map = new Map<string, Row>();
      for (const d of docs) {
        const row = map.get(d.party.id) ?? {
          party: d.party,
          current: 0,
          days31to60: 0,
          days61to90: 0,
          over90: 0,
          total: 0,
        };
        const b: AgeBucket = ageBucket(d.postingDate, asOn);
        row[b] = round2(row[b] + d.outstanding);
        row.total = round2(row.total + d.outstanding);
        map.set(d.party.id, row);
      }
      const rows = [...map.values()].sort(
        (a, b) => b.total - a.total || a.party.name.localeCompare(b.party.name),
      );
      const totals = rows.reduce(
        (t, r) => ({
          current: round2(t.current + r.current),
          days31to60: round2(t.days31to60 + r.days31to60),
          days61to90: round2(t.days61to90 + r.days61to90),
          over90: round2(t.over90 + r.over90),
          total: round2(t.total + r.total),
        }),
        { current: 0, days31to60: 0, days61to90: 0, over90: 0, total: 0 },
      );
      return { rows, totals };
    };
    const receivables =
      q.partyType === 'SUPPLIER'
        ? []
        : await this.prisma.salesInvoice.findMany({
            where: { status: 'SUBMITTED', outstandingAmount: { gt: 0 } },
            include: { customer: { select: { id: true, code: true, name: true } } },
          });
    const payables =
      q.partyType === 'CUSTOMER'
        ? []
        : await this.prisma.purchaseInvoice.findMany({
            where: { status: 'SUBMITTED', outstandingAmount: { gt: 0 } },
            include: { supplier: { select: { id: true, code: true, name: true } } },
          });
    return {
      asOn: asOn.toISOString().slice(0, 10),
      receivables: fold(
        receivables.map((r) => ({
          party: r.customer,
          postingDate: r.postingDate,
          outstanding: Number(r.outstandingAmount),
        })),
      ),
      payables: fold(
        payables.map((p) => ({
          party: p.supplier,
          postingDate: p.postingDate,
          outstanding: Number(p.outstandingAmount),
        })),
      ),
    };
  }

  /** TDS we deducted from suppliers (to deposit) and TDS customers deducted from us (to claim). */
  async tdsReport(q: DateRangeQuery) {
    const dateFilter = dateRange(q.fromDate, q.toDate);
    const [bills, customerCuts] = await Promise.all([
      this.prisma.purchaseInvoice.findMany({
        where: {
          status: 'SUBMITTED',
          tdsAmount: { gt: 0 },
          ...(dateFilter ? { postingDate: dateFilter } : {}),
        },
        include: {
          supplier: { select: { id: true, code: true, name: true, pan: true } },
          tdsCategory: { select: { name: true } },
        },
        orderBy: [{ postingDate: 'asc' }, { code: 'asc' }],
      }),
      this.prisma.customerPaymentAllocation.findMany({
        where: {
          tdsAmount: { gt: 0 },
          customerPayment: {
            ...ofSelectedCompany(),
            status: 'SUBMITTED',
            ...(dateFilter ? { postingDate: dateFilter } : {}),
          },
        },
        include: {
          customerPayment: {
            select: {
              code: true,
              postingDate: true,
              customer: { select: { id: true, code: true, name: true } },
            },
          },
          salesInvoice: { select: { code: true } },
        },
        orderBy: { customerPayment: { postingDate: 'asc' } },
      }),
    ]);

    const deducted = bills.map((b) => ({
      id: b.id,
      code: b.code,
      billNo: b.billNo,
      postingDate: b.postingDate.toISOString().slice(0, 10),
      supplier: { id: b.supplier.id, code: b.supplier.code, name: b.supplier.name },
      pan: b.supplier.pan,
      section: b.tdsCategory?.name ?? 'Not set',
      taxableValue: Number(b.subtotal),
      tdsAmount: Number(b.tdsAmount),
      depositDueDate: tdsDepositDueDate(b.postingDate),
    }));
    const bySection = new Map<
      string,
      { section: string; bills: number; taxableValue: number; tdsAmount: number }
    >();
    for (const d of deducted) {
      const s = bySection.get(d.section) ?? {
        section: d.section,
        bills: 0,
        taxableValue: 0,
        tdsAmount: 0,
      };
      s.bills += 1;
      s.taxableValue = round2(s.taxableValue + d.taxableValue);
      s.tdsAmount = round2(s.tdsAmount + d.tdsAmount);
      bySection.set(d.section, s);
    }
    const byCustomers = customerCuts.map((c) => ({
      paymentCode: c.customerPayment.code,
      postingDate: c.customerPayment.postingDate.toISOString().slice(0, 10),
      customer: c.customerPayment.customer,
      invoiceCode: c.salesInvoice.code,
      tdsAmount: Number(c.tdsAmount),
    }));
    return {
      summary: {
        tdsToDeposit: round2(deducted.reduce((s, x) => s + x.tdsAmount, 0)),
        tdsClaimable: round2(byCustomers.reduce((s, x) => s + x.tdsAmount, 0)),
      },
      bySection: [...bySection.values()],
      deducted,
      byCustomers,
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

  /**
   * GSTR-1 from the accounting books: their GST sales register says which part of the return each
   * line belongs to, and their HSN report gives table 12. Both are only reports.
   */
  async gstr1(q: DateRangeQuery, ctx: RequestContext) {
    const co = await this.readyCompany();
    const { fromDate, toDate } = defaultFyRange(q.fromDate, q.toDate);
    const qs = new URLSearchParams({ fromDate, toDate }).toString();
    const report = (kind: ErpReportKind) =>
      this.engine.request<ErpTable>('GET', `/reports/accounting/${kind}?${qs}`, {
        correlationId: ctx.correlationId ?? 'rpt-gstr-1',
        tenantId: co.id,
      });
    const [register, hsn] = await Promise.all([
      report('gst-sales-register'),
      report('gst-hsn-outward'),
    ]);
    // the Total line is a list; document and HSN lines are objects
    const lines = <T>(t: ErpTable) =>
      t.result.filter((x): x is T => !!x && typeof x === 'object' && !Array.isArray(x));

    const documents = new Map<string, RegisterLine[]>();
    for (const l of lines<RegisterLine>(register)) {
      if (!l.invoice_no) continue;
      documents.set(l.invoice_no, [...(documents.get(l.invoice_no) ?? []), l]);
    }

    const names = { erpName: { in: [...documents.keys()] } };
    const [invoices, notes] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where: names,
        select: { code: true, erpName: true },
      }),
      this.prisma.creditNote.findMany({
        where: names,
        select: { code: true, erpName: true, salesInvoice: { select: { code: true } } },
      }),
    ]);
    const codes = new Map([...invoices, ...notes].map((d) => [d.erpName, d.code]));
    const against = new Map(notes.map((n) => [n.erpName, n.salesInvoice.code]));

    const b2b: object[] = [];
    const b2c: object[] = [];
    const cdnr: object[] = [];
    const inDateOrder = [...documents].sort(([an, a], [bn, b]) =>
      `${a[0]!.posting_date} ${an}`.localeCompare(`${b[0]!.posting_date} ${bn}`),
    );
    for (const [name, rows] of inDateOrder) {
      const first = rows[0]!;
      const note = !!first.is_return || !!first.is_debit_note;
      // the books count a credit note as a minus; the return lists it as an amount
      const sign = first.is_return ? -1 : 1;
      const sum = (k: 'taxable_value' | 'cgst_amount' | 'sgst_amount' | 'igst_amount' | 'total_amount') =>
        round2(sign * rows.reduce((t, r) => t + Number(r[k] ?? 0), 0));
      const row = {
        code: codes.get(name) ?? name,
        postingDate: String(first.posting_date).slice(0, 10),
        customerName: first.customer_name,
        gstin: first.billing_address_gstin || null,
        taxableValue: sum('taxable_value'),
        cgst: sum('cgst_amount'),
        sgst: sum('sgst_amount'),
        igst: sum('igst_amount'),
      };
      if (note) {
        cdnr.push({ ...row, againstInvoice: against.get(name) ?? '', noteValue: sum('total_amount') });
      } else if (row.gstin) {
        b2b.push({ ...row, invoiceValue: sum('total_amount') });
      } else {
        // B2C (Others), B2C (Large), exports and so on
        b2c.push({ ...row, section: first.invoice_category, invoiceValue: sum('total_amount') });
      }
    }

    // the books give HSN lines apart for B2B, B2C and tax rate; this table has one per code and unit
    const byHsn = new Map<string, HsnTotal>();
    for (const l of lines<HsnReportLine>(hsn)) {
      const key = `${l.hsn_code}:${l.uom}`;
      const cur = byHsn.get(key) ?? {
        hsnCode: l.hsn_code,
        description: l.description,
        uom: l.uom,
        totalQty: 0,
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
      };
      cur.totalQty = round3(cur.totalQty + Number(l.quantity));
      cur.taxableValue = round2(cur.taxableValue + Number(l.total_taxable_value));
      cur.cgst = round2(cur.cgst + Number(l.total_cgst_amount));
      cur.sgst = round2(cur.sgst + Number(l.total_sgst_amount));
      cur.igst = round2(cur.igst + Number(l.total_igst_amount));
      byHsn.set(key, cur);
    }

    return { b2b, b2c, cdnr, hsnSummary: [...byHsn.values()] };
  }

  /**
   * GSTR-3B as the accounting books work it out. It is a monthly return, so the dates must be
   * one whole month; with no dates, the current month.
   */
  async gstr3b(q: DateRangeQuery, ctx: RequestContext) {
    const month = returnMonth(q.fromDate, q.toDate);
    const co = await this.readyCompany();
    const books = await this.engine.request<BooksGstr3b>(
      'GET',
      `/reports/accounting/gstr-3b?month=${month}`,
      { correlationId: ctx.correlationId ?? 'rpt-gstr-3b', tenantId: co.id },
    );
    const { outwardSupplies: out, eligibleItc: itc, inwardReverseCharge: rcm } = books;
    return {
      ...books,
      netTaxPayable: {
        cgst: round2(out.cgst - itc.cgst),
        sgst: round2(out.sgst - itc.sgst),
        igst: round2(out.igst - itc.igst),
        total: round2(out.cgst + out.sgst + out.igst - (itc.cgst + itc.sgst + itc.igst)),
      },
      reverseChargePayableInCash: round2(rcm.cgst + rcm.sgst + rcm.igst),
    };
  }

  /** By HSN code, net of credit and debit notes (each note counts in the period it is dated). */
  async hsnSummary(q: DateRangeQuery) {
    const dateFilter = dateRange(q.fromDate, q.toDate);
    // Document lines have no company of their own, so it is asked of the document they belong to:
    // without this every company's lines are added together.
    const posted = {
      ...ofSelectedCompany(),
      status: 'SUBMITTED' as const,
      ...(dateFilter ? { postingDate: dateFilter } : {}),
    };
    const include = { item: { include: { hsnCode: true } }, uom: true } as const;
    const [siLines, cnLines, piLines, dnLines] = await Promise.all([
      this.prisma.salesInvoiceItem.findMany({ where: { salesInvoice: posted }, include }),
      this.prisma.creditNoteItem.findMany({ where: { creditNote: posted }, include }),
      this.prisma.purchaseInvoiceItem.findMany({ where: { purchaseInvoice: posted }, include }),
      this.prisma.debitNoteItem.findMany({ where: { debitNote: posted }, include }),
    ]);

    return {
      outward: aggregateHsn(siLines, cnLines),
      inward: aggregateHsn(piLines, dnLines),
    };
  }

  /**
   * Documents the books do not have yet: submitted ones still waiting or failed, and cancelled
   * ones whose cancellation has not reached accounting. Reports are incomplete while any exist.
   */
  async unsynced() {
    const args = {
      where: {
        syncStatus: { not: 'SUCCESS' as const },
        OR: [
          { status: 'SUBMITTED' as const },
          { status: 'CANCELLED' as const, erpName: { not: null } },
        ],
      },
      select: { code: true, syncStatus: true },
      orderBy: { code: 'asc' as const },
    };
    const groups = await Promise.all([
      this.prisma.salesInvoice.findMany(args).then((r) => ({ type: 'Sales invoice', side: 'sales', r })),
      this.prisma.creditNote.findMany(args).then((r) => ({ type: 'Credit note', side: 'sales', r })),
      this.prisma.customerPayment.findMany(args).then((r) => ({ type: 'Receipt', side: 'sales', r })),
      this.prisma.purchaseInvoice.findMany(args).then((r) => ({ type: 'Purchase bill', side: 'purchase', r })),
      this.prisma.debitNote.findMany(args).then((r) => ({ type: 'Debit note', side: 'purchase', r })),
      this.prisma.supplierPayment.findMany(args).then((r) => ({ type: 'Payment', side: 'purchase', r })),
    ]);
    const all = groups.flatMap((g) =>
      g.r.map((d) => ({
        type: g.type,
        side: g.side,
        code: d.code,
        failed: d.syncStatus === 'FAILED',
      })),
    );
    // the failed ones first: they need someone to act
    all.sort((a, b) => Number(b.failed) - Number(a.failed));
    const failed = all.filter((d) => d.failed).length;
    return { total: all.length, failed, waiting: all.length - failed, documents: all.slice(0, 10) };
  }

  async erpFinancialReport(
    kind: 'trial-balance' | 'profit-and-loss' | 'balance-sheet' | 'general-ledger' | ErpReportKind,
    q: GeneralLedgerQuery,
    ctx: RequestContext,
  ) {
    const co = await this.readyCompany();
    const { fromDate, toDate } = defaultFyRange(q.fromDate, q.toDate);
    const qs = new URLSearchParams({ fromDate, toDate });
    let party = q.party;
    if (q.partyId) {
      if (!q.partyType) {
        throw new AppError(
          ErrorCode.VALIDATION_FAILED,
          'partyType is required with partyId',
          HttpStatus.BAD_REQUEST,
        );
      }
      const row =
        q.partyType === 'Customer'
          ? await this.prisma.customer.findUnique({
              where: { id: q.partyId },
              select: { erpName: true },
            })
          : await this.prisma.supplier.findUnique({
              where: { id: q.partyId },
              select: { erpName: true },
            });
      if (!row) {
        throw new AppError(ErrorCode.NOT_FOUND, `${q.partyType} not found`, HttpStatus.NOT_FOUND);
      }
      if (!row.erpName) {
        throw new AppError(
          ErrorCode.CONFLICT_STATE,
          `This ${q.partyType.toLowerCase()} is not in accounting yet: wait for its sync to succeed`,
          HttpStatus.CONFLICT,
        );
      }
      party = row.erpName;
    }
    if (q.partyType) qs.set('partyType', q.partyType);
    if (party) qs.set('party', party);
    const report = await this.engine.request<ErpTable>(
      'GET',
      `/reports/accounting/${kind}?${qs.toString()}`,
      { correlationId: ctx.correlationId ?? `rpt-${kind}`, tenantId: co.id },
    );
    return this.withOurNumbers(report);
  }

  /**
   * The books name documents their own way (PINV-26-00014). Puts this app's number (PINV-0001)
   * beside it, so a row can be found on the Sales and Purchases screens.
   */
  private async withOurNumbers(report: ErpTable): Promise<ErpTable> {
    const columns = report?.columns ?? [];
    const at = columns.findIndex((c) =>
      DOCUMENT_FIELDS.includes((c as { fieldname?: string } | null)?.fieldname ?? ''),
    );
    if (at < 0) return report;
    const field = (columns[at] as { fieldname: string }).fieldname;
    const nameOf = (row: unknown) =>
      Array.isArray(row) ? undefined : (row as Record<string, unknown>)?.[field];
    const names = [...new Set(report.result.map(nameOf).filter((n) => typeof n === 'string'))];
    if (!names.length) return report;

    const args = {
      where: { erpName: { in: names as string[] } },
      select: { code: true, erpName: true },
    };
    const found = await Promise.all([
      this.prisma.salesInvoice.findMany(args),
      this.prisma.creditNote.findMany(args),
      this.prisma.customerPayment.findMany(args),
      this.prisma.purchaseInvoice.findMany(args),
      this.prisma.debitNote.findMany(args),
      this.prisma.supplierPayment.findMany(args),
    ]);
    const codes = new Map(found.flat().map((d) => [d.erpName, d.code]));
    if (!codes.size) return report;

    return {
      columns: columns.toSpliced(at + 1, 0, {
        fieldname: 'app_code',
        label: 'Our number',
        fieldtype: 'Data',
      }),
      // list rows (the Total line) go by position, so they need the same extra place
      result: report.result.map((row) =>
        Array.isArray(row)
          ? row.toSpliced(at + 1, 0, null)
          : { ...(row as object), app_code: codes.get(nameOf(row) as string) ?? '' },
      ),
    };
  }

  private async readyCompany() {
    const company = await selectedCompany(this.prisma);
    if (!company)
      throw new AppError(
        ErrorCode.NOT_FOUND,
        'Company (none set up yet) not found',
        HttpStatus.NOT_FOUND,
      );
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

interface HsnLine {
  qty: unknown;
  amount: unknown;
  cgstAmount: unknown;
  sgstAmount: unknown;
  igstAmount: unknown;
  item: { hsnCode: { code: string; description: string } };
  uom: { name: string };
}

/** Adds up the invoice lines and takes the note lines off them. */
function aggregateHsn(lines: HsnLine[], notes: HsnLine[]) {
  const map = new Map<
    string,
    {
      hsnCode: string;
      description: string;
      uom: string;
      totalQty: number;
      taxableValue: number;
      cgst: number;
      sgst: number;
      igst: number;
    }
  >();
  const signed = [
    ...lines.map((l) => ({ l, sign: 1 })),
    ...notes.map((l) => ({ l, sign: -1 })),
  ];
  for (const { l, sign } of signed) {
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
    cur.totalQty = round3(cur.totalQty + sign * Number(l.qty));
    cur.taxableValue = round2(cur.taxableValue + sign * Number(l.amount));
    cur.cgst = round2(cur.cgst + sign * Number(l.cgstAmount));
    cur.sgst = round2(cur.sgst + sign * Number(l.sgstAmount));
    cur.igst = round2(cur.igst + sign * Number(l.igstAmount));
    map.set(key, cur);
  }
  return [...map.values()];
}

/** A filter for tables reached through a relation, which the automatic company filter does not cover. */
function ofSelectedCompany() {
  const companyId = selectedCompanyId();
  return companyId ? { companyId } : {};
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
