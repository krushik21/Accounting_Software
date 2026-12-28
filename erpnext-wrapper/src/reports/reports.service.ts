import { Injectable } from '@nestjs/common';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireActiveTenant } from '../tenants/active-tenant.js';
import type { AccountingReportQuery } from './dto/reports.dto.js';
import {
  gstr1Advances,
  gstr1Documents,
  gstr1Hsn,
  tdsDeductions,
  tdsReceivable,
  tdsByJournal,
  toReportTable,
} from './format.js';

/** ERPNext reports we pass through as they are: our name for it, and the filters each one needs. */
export const ERP_REPORTS = {
  'sales-register': 'Sales Register',
  'purchase-register': 'Purchase Register',
  receivables: 'Accounts Receivable',
  payables: 'Accounts Payable',
  'receivables-ageing': 'Accounts Receivable Summary',
  'payables-ageing': 'Accounts Payable Summary',
  'gst-hsn-outward': 'HSN-wise-summary of outward supplies',
  'cash-flow': 'Cash Flow',
  'day-book': 'Day Book',
  'customer-ledger-summary': 'Customer Ledger Summary',
  'supplier-ledger-summary': 'Supplier Ledger Summary',
  'item-sales-register': 'Item-wise Sales Register',
  'item-purchase-register': 'Item-wise Purchase Register',
  'gst-sales-register': 'GST Sales Register',
  'gst-purchase-register': 'GST Purchase Register',
  'gst-hsn-inward': 'HSN-wise-summary of inward supplies',
  'gst-balance': 'GST Balance',
} as const;
export type ErpReportKind = keyof typeof ERP_REPORTS;
export const isErpReportKind = (k: string): k is ErpReportKind => Object.hasOwn(ERP_REPORTS, k);

/** The registers that list invoices one by one, and the invoices they list. */
const REGISTERS: Partial<Record<ErpReportKind, 'Sales Invoice' | 'Purchase Invoice'>> = {
  'sales-register': 'Sales Invoice',
  'purchase-register': 'Purchase Invoice',
  'item-sales-register': 'Sales Invoice',
  'item-purchase-register': 'Purchase Invoice',
};

type Table = { columns: unknown[]; result: unknown[] };

/** Takes these documents' rows out of a register, and their amounts out of its total line. */
export function withoutDocuments(report: Table, names: Set<string>): Table {
  if (!names.size) return report;
  const listed = (row: unknown) => {
    const r = row as { voucher_no?: string; invoice?: string; invoice_no?: string };
    return names.has(r.voucher_no ?? r.invoice ?? r.invoice_no ?? '');
  };
  const removed = report.result.filter((r) => !Array.isArray(r) && listed(r));
  if (!removed.length) return report;
  const field = (i: number) => (report.columns[i] as { fieldname?: string } | null)?.fieldname;
  return {
    columns: report.columns,
    result: report.result
      .filter((r) => !removed.includes(r))
      // the total line is a list, one value for each column
      .map((r) =>
        Array.isArray(r)
          ? r.map((value, i) =>
              typeof value === 'number' && field(i) !== 'rate'
                ? Math.round(
                    (value -
                      removed.reduce<number>(
                        (sum, row) =>
                          sum + (Number((row as Record<string, unknown>)[field(i) ?? '']) || 0),
                        0,
                      )) *
                      100,
                  ) / 100
                : value,
            )
          : r,
      ),
  };
}

/** Filters of the dues reports: what is owed today, aged from the invoice date (0-30, 31-60...). */
function dues(company: string, partyType: 'Customer' | 'Supplier') {
  return {
    company,
    party_type: partyType,
    // the business's calendar day, not the server's UTC one
    report_date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()),
    ageing_based_on: 'Posting Date',
    range: '30, 60, 90',
  };
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

interface Gstr3bDoc {
  json_output?: string;
}
type Amounts = Partial<Record<'txval' | 'iamt' | 'camt' | 'samt', number>> & { ty?: string };

/** The parts of the return this app shows, out of the JSON the GST portal takes. */
export function readGstr3b(doc: Gstr3bDoc) {
  if (!doc.json_output) {
    throw new WrapperError(
      ErrorCode.ENGINE_VALIDATION_ERROR,
      'The accounting books did not return a GSTR-3B',
      502,
    );
  }
  const r = JSON.parse(doc.json_output) as {
    sup_details: Record<'osup_det' | 'osup_zero' | 'osup_nil_exmp' | 'isup_rev', Amounts>;
    itc_elg: { itc_net: Amounts; itc_rev?: Amounts[]; itc_inelg?: Amounts[] };
  };
  const sum = (rows: (Amounts | undefined)[]) => {
    const add = (k: 'txval' | 'iamt' | 'camt' | 'samt') =>
      Math.round(rows.reduce((t, x) => t + Number(x?.[k] ?? 0), 0) * 100) / 100;
    return { taxableValue: add('txval'), cgst: add('camt'), sgst: add('samt'), igst: add('iamt') };
  };
  const tax = ({ cgst, sgst, igst }: ReturnType<typeof sum>) => ({ cgst, sgst, igst });
  const { osup_det, osup_zero, osup_nil_exmp, isup_rev } = r.sup_details;
  return {
    outwardSupplies: sum([osup_det, osup_zero, osup_nil_exmp]),
    eligibleItc: tax(sum([r.itc_elg.itc_net])),
    // credit not allowed: section 17(5) and rules 42/43 (RUL), and place-of-supply limits
    blockedItc: tax(
      sum([
        ...(r.itc_elg.itc_rev ?? []).filter((x) => x.ty === 'RUL'),
        ...(r.itc_elg.itc_inelg ?? []),
      ]),
    ),
    inwardReverseCharge: sum([isup_rev]),
  };
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly erp: ErpNextClient,
  ) {}

  async trialBalance(tenantId: string, q: AccountingReportQuery) {
    const company = await this.company(tenantId);
    const fy = await this.fiscalYear(q.fromDate);
    return toReportTable(
      await this.erp.runReport('Trial Balance', {
        company,
        fiscal_year: fy,
        from_date: q.fromDate,
        to_date: q.toDate,
        with_period_closing_entry_for_opening: 1,
        with_period_closing_entry_for_current_period: 1,
        show_zero_values: 0,
      }),
    );
  }

  async profitAndLoss(tenantId: string, q: AccountingReportQuery) {
    const company = await this.company(tenantId);
    const fy = await this.fiscalYear(q.fromDate);
    return toReportTable(
      await this.erp.runReport('Profit and Loss Statement', {
        company,
        filter_based_on: 'Date Range',
        period_start_date: q.fromDate,
        period_end_date: q.toDate,
        from_fiscal_year: fy,
        to_fiscal_year: fy,
        periodicity: 'Yearly',
      }),
    );
  }

  async balanceSheet(tenantId: string, q: AccountingReportQuery) {
    const company = await this.company(tenantId);
    const fy = await this.fiscalYear(q.fromDate);
    return toReportTable(
      await this.erp.runReport('Balance Sheet', {
        company,
        filter_based_on: 'Date Range',
        period_start_date: q.fromDate,
        period_end_date: q.toDate,
        from_fiscal_year: fy,
        to_fiscal_year: fy,
        periodicity: 'Yearly',
      }),
    );
  }

  async generalLedger(tenantId: string, q: AccountingReportQuery) {
    const company = await this.company(tenantId);
    return toReportTable(
      await this.erp.runReport('General Ledger', {
        company,
        from_date: q.fromDate,
        to_date: q.toDate,
        ...(q.partyType ? { party_type: q.partyType } : {}),
        ...(q.party ? { party: [q.party] } : {}),
        group_by: 'Group by Voucher (Consolidated)',
      }),
    );
  }

  /**
   * GSTR-3B of one month, worked out by India Compliance. It only does so when its
   * "GSTR 3B Report" document is saved, so the month's document is made once and saved again
   * (which recalculates it) every time after. It holds figures only and posts nothing.
   */
  async gstr3b(tenantId: string, month: string) {
    const company = await this.company(tenantId);
    const gstin = await this.companyGstin(company);
    const [year, no] = month.split('-').map(Number);
    const monthName = MONTHS[no! - 1]!;
    const doc = {
      company,
      company_gstin: gstin,
      year: String(year),
      month_or_quarter: monthName,
      // our screens date everything by posting date, not by the month credit was claimed in
      filter_by: 'Posting Date',
      enqueue_report: 0,
    };
    const name = `GSTR3B-${monthName}-${year}-${gstin}`;
    const save = () => this.erp.updateDoc<Gstr3bDoc>('GSTR 3B Report', name, doc);
    let saved: Gstr3bDoc;
    if (await this.erp.getDoc('GSTR 3B Report', name)) saved = await save();
    else {
      try {
        saved = await this.erp.insertDoc<Gstr3bDoc>('GSTR 3B Report', doc);
      } catch (err) {
        // someone else made it a moment ago
        if (!(await this.erp.getDoc('GSTR 3B Report', name))) throw err;
        saved = await save();
      }
    }
    return readGstr3b(saved);
  }

  /** The sales of a period as GSTR-1 lists them: one line per document, and the HSN table. */
  async gstr1(tenantId: string, q: AccountingReportQuery) {
    const company = await this.company(tenantId);
    const run = async (kind: ErpReportKind) =>
      this.erp.runReport(ERP_REPORTS[kind], await this.filtersFor(kind, company, q));
    const [register, hsn, advances] = await Promise.all([
      run('gst-sales-register'),
      run('gst-hsn-outward'),
      this.erp.runReport('GST Advance Detail', {
        company,
        from_date: q.fromDate,
        to_date: q.toDate,
        show_for_period: 1,
      }),
    ]);
    return {
      documents: gstr1Documents(register),
      hsnSummary: gstr1Hsn(hsn),
      advances: gstr1Advances(advances),
    };
  }

  /** TDS both ways: deducted from suppliers, and kept back by customers. */
  async tds(tenantId: string, q: AccountingReportQuery) {
    const company = await this.company(tenantId);
    const doc = await this.erp.getDoc<{ abbr: string }>('Company', company);
    /** Ledger lines of one TDS account in the period. */
    const ledger = (account: string, extra: [string, string, string | number][] = []) =>
      this.erp.listDocs<{
        voucher_no: string;
        posting_date: string;
        debit: number;
        credit: number;
      }>('GL Entry', {
        filters: [
          ['company', '=', company],
          ['account', '=', `${account} - ${doc?.abbr}`],
          ['is_cancelled', '=', 0],
          ['is_opening', '=', 'No'],
          ['posting_date', '>=', q.fromDate],
          ['posting_date', '<=', q.toDate],
          ...extra,
        ],
        fields: ['voucher_no', 'posting_date', 'debit', 'credit'],
        limit: 100_000,
      });
    const [report, receivable, byVoucher] = await Promise.all([
      this.erp.runReport('Tax Withholding Details', {
        company,
        party_type: 'Supplier',
        from_date: q.fromDate,
        to_date: q.toDate,
      }),
      // ERPNext's TDS reports cover deductions we made; what customers deducted is in the ledger
      ledger('TDS Receivable'),
      // TDS put into the payable account by a journal voucher is in no deduction report either
      ledger('TDS Payable', [['voucher_type', '=', 'Journal Entry']]),
    ]);
    return {
      deducted: tdsDeductions(report),
      receivable: tdsReceivable(receivable),
      journals: tdsByJournal(byVoucher),
    };
  }

  async erpReport(tenantId: string, kind: ErpReportKind, q: AccountingReportQuery) {
    const company = await this.company(tenantId);
    const report = await this.erp.runReport(
      ERP_REPORTS[kind],
      await this.filtersFor(kind, company, q),
    );
    const doctype = REGISTERS[kind];
    if (!doctype) return toReportTable(report);
    // bills brought over from the old books are not sales or purchases made now
    const opening = await this.erp.listDocs<{ name: string }>(doctype, {
      filters: [
        ['company', '=', company],
        ['is_opening', '=', 'Yes'],
        ['docstatus', '=', 1],
      ],
      limit: 100_000,
    });
    return toReportTable(withoutDocuments(report, new Set(opening.map((d) => d.name))));
  }

  private async filtersFor(
    kind: ErpReportKind,
    company: string,
    q: AccountingReportQuery,
  ): Promise<Record<string, unknown>> {
    const range = { company, from_date: q.fromDate, to_date: q.toDate };
    // the India Compliance registers take the two dates as one range
    const gstRange = { ...range, date_range: [q.fromDate, q.toDate] };
    switch (kind) {
      case 'receivables':
      case 'receivables-ageing':
        return dues(company, 'Customer');
      case 'payables':
      case 'payables-ageing':
        return dues(company, 'Supplier');
      case 'gst-hsn-outward':
        return { ...range, company_gstin: await this.companyGstin(company) };
      case 'cash-flow':
        return {
          company,
          filter_based_on: 'Date Range',
          period_start_date: q.fromDate,
          period_end_date: q.toDate,
          from_fiscal_year: await this.fiscalYear(q.fromDate),
          to_fiscal_year: await this.fiscalYear(q.toDate),
          periodicity: 'Yearly',
        };
      case 'gst-sales-register':
        return { ...gstRange, summary_by: 'Summary by Item' };
      case 'gst-purchase-register':
        // section 4 = input tax credit; by posting date, so it lines up with our other reports
        return {
          ...gstRange,
          summary_by: 'Summary by Item',
          sub_section: '4',
          filter_by: 'Posting Date',
        };
      case 'gst-hsn-inward':
        return {
          ...range,
          company_gstin: await this.companyGstin(company),
          filter_by: 'Posting Date',
        };
      default:
        return range;
    }
  }

  private async companyGstin(company: string): Promise<string> {
    const doc = await this.erp.getDoc<{ gstin?: string }>('Company', company);
    if (!doc?.gstin) {
      throw new WrapperError(
        ErrorCode.VALIDATION_FAILED,
        'The company has no GSTIN in accounting, so this GST report cannot be prepared',
        400,
      );
    }
    return doc.gstin;
  }

  private async fiscalYear(fromDate: string): Promise<string> {
    const d = new Date(fromDate);
    const yr = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
    const rows = await this.erp.listDocs<{ name: string }>('Fiscal Year', {
      filters: [
        ['year_start_date', '<=', fromDate],
        ['year_end_date', '>=', fromDate],
      ],
      limit: 1,
    });
    return rows[0]?.name ?? `${yr}-${yr + 1}`;
  }

  private async company(tenantId: string): Promise<string> {
    const tenant = await requireActiveTenant(this.prisma, tenantId);
    return tenant.erpCompany;
  }
}
