import { Injectable } from '@nestjs/common';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireActiveTenant } from '../tenants/active-tenant.js';
import type { AccountingReportQuery } from './dto/reports.dto.js';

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

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly erp: ErpNextClient,
  ) {}

  async trialBalance(tenantId: string, q: AccountingReportQuery) {
    const company = await this.company(tenantId);
    const fy = await this.fiscalYear(q.fromDate);
    return this.erp.runReport('Trial Balance', {
      company,
      fiscal_year: fy,
      from_date: q.fromDate,
      to_date: q.toDate,
      with_period_closing_entry_for_opening: 1,
      with_period_closing_entry_for_current_period: 1,
      show_zero_values: 0,
    });
  }

  async profitAndLoss(tenantId: string, q: AccountingReportQuery) {
    const company = await this.company(tenantId);
    const fy = await this.fiscalYear(q.fromDate);
    return this.erp.runReport('Profit and Loss Statement', {
      company,
      filter_based_on: 'Date Range',
      period_start_date: q.fromDate,
      period_end_date: q.toDate,
      from_fiscal_year: fy,
      to_fiscal_year: fy,
      periodicity: 'Yearly',
    });
  }

  async balanceSheet(tenantId: string, q: AccountingReportQuery) {
    const company = await this.company(tenantId);
    const fy = await this.fiscalYear(q.fromDate);
    return this.erp.runReport('Balance Sheet', {
      company,
      filter_based_on: 'Date Range',
      period_start_date: q.fromDate,
      period_end_date: q.toDate,
      from_fiscal_year: fy,
      to_fiscal_year: fy,
      periodicity: 'Yearly',
    });
  }

  async generalLedger(tenantId: string, q: AccountingReportQuery) {
    const company = await this.company(tenantId);
    return this.erp.runReport('General Ledger', {
      company,
      from_date: q.fromDate,
      to_date: q.toDate,
      ...(q.partyType ? { party_type: q.partyType } : {}),
      ...(q.party ? { party: [q.party] } : {}),
      group_by: 'Group by Voucher (Consolidated)',
    });
  }

  async erpReport(tenantId: string, kind: ErpReportKind, q: AccountingReportQuery) {
    const company = await this.company(tenantId);
    return this.erp.runReport(ERP_REPORTS[kind], await this.filtersFor(kind, company, q));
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
        return { ...gstRange, summary_by: 'Summary by Item', sub_section: '4', filter_by: 'Posting Date' };
      case 'gst-hsn-inward':
        return { ...range, company_gstin: await this.companyGstin(company), filter_by: 'Posting Date' };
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
      filters: [['year_start_date', '<=', fromDate], ['year_end_date', '>=', fromDate]],
      limit: 1,
    });
    return rows[0]?.name ?? `${yr}-${yr + 1}`;
  }

  private async company(tenantId: string): Promise<string> {
    const tenant = await requireActiveTenant(this.prisma, tenantId);
    return tenant.erpCompany;
  }
}
