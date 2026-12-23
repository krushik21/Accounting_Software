import { describe, expect, it } from 'vitest';
import type { ErpNextClient } from '../erpnext/erpnext.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ERP_REPORTS, ReportsService, type ErpReportKind } from './reports.service.js';

describe('ReportsService (Wrapper unit)', () => {
  it('calls ERPNext query_report.run for Trial Balance, P&L, Balance Sheet, and General Ledger', async () => {
    const calls: { reportName: string; filters: Record<string, unknown> }[] = [];
    const erp = {
      listDocs: async () => [{ name: '2026-2027' }],
      runReport: async (reportName: string, filters: Record<string, unknown>) => {
        calls.push({ reportName, filters });
        return { columns: [], result: [{ account: 'Cash - SKT', debit: 1000 }] };
      },
    } as unknown as ErpNextClient;
    const prisma = {
      tenant: {
        findUnique: async () => ({ tenantId: 't1', erpCompany: 'Shree Krishna Textiles', status: 'ACTIVE' }),
      },
    } as unknown as PrismaService;
    const svc = new ReportsService(prisma, erp);

    const q = { fromDate: '2026-04-01', toDate: '2027-03-31' };
    await svc.trialBalance('t1', q);
    await svc.profitAndLoss('t1', q);
    await svc.balanceSheet('t1', q);
    await svc.generalLedger('t1', { ...q, partyType: 'Customer', party: 'Meera Garments' });

    expect(calls.map((c) => c.reportName)).toEqual([
      'Trial Balance',
      'Profit and Loss Statement',
      'Balance Sheet',
      'General Ledger',
    ]);
    expect(calls[0].filters.fiscal_year).toBe('2026-2027');
    expect(calls[3].filters.party).toEqual(['Meera Garments']);
  });

  it('gives each pass-through report the filters ERPNext needs', async () => {
    const calls: { reportName: string; filters: Record<string, unknown> }[] = [];
    const erp = {
      listDocs: async (_d: string, o: { filters: [string, string, string][] }) => [
        { name: o.filters[0]![2] >= '2027-04-01' ? '2027-2028' : '2026-2027' },
      ],
      getDoc: async () => ({ gstin: '24AABFM4821K1ZF' }),
      runReport: async (reportName: string, filters: Record<string, unknown>) => {
        calls.push({ reportName, filters });
        return { columns: [], result: [] };
      },
    } as unknown as ErpNextClient;
    const prisma = {
      tenant: {
        findUnique: async () => ({ tenantId: 't1', erpCompany: 'Mahavir Textiles', status: 'ACTIVE' }),
      },
    } as unknown as PrismaService;
    const svc = new ReportsService(prisma, erp);
    const q = { fromDate: '2026-04-01', toDate: '2027-04-30' };

    for (const kind of Object.keys(ERP_REPORTS) as ErpReportKind[]) await svc.erpReport('t1', kind, q);

    expect(calls.map((c) => c.reportName)).toEqual(Object.values(ERP_REPORTS));
    const by = (name: string) => calls.find((c) => c.reportName === name)!.filters;
    expect(by('Cash Flow')).toMatchObject({ from_fiscal_year: '2026-2027', to_fiscal_year: '2027-2028' });
    expect(by('GST Purchase Register')).toMatchObject({
      date_range: ['2026-04-01', '2027-04-30'],
      sub_section: '4',
    });
    expect(by('HSN-wise-summary of inward supplies').company_gstin).toBe('24AABFM4821K1ZF');
    expect(by('Day Book')).toEqual({
      company: 'Mahavir Textiles',
      from_date: '2026-04-01',
      to_date: '2027-04-30',
    });
  });
});
