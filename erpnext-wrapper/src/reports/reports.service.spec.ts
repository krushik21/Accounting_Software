import { describe, expect, it } from 'vitest';
import type { ErpNextClient } from '../erpnext/erpnext.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ReportsService } from './reports.service.js';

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
});
