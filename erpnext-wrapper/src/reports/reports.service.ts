import { Injectable } from '@nestjs/common';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireActiveTenant } from '../tenants/active-tenant.js';
import type { AccountingReportQuery } from './dto/reports.dto.js';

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
