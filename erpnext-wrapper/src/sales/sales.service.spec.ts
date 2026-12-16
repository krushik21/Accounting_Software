import { describe, expect, it } from 'vitest';
import type { ErpNextClient } from '../erpnext/erpnext.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { FakeErpNext } from '../../test/support/fake-erpnext.js';
import { SalesService } from './sales.service.js';

const CO = 'Shree Krishna Textiles';

function makeService() {
  const erp = new FakeErpNext();
  erp.docs.set(
    'Company',
    new Map([[CO, { name: CO, abbr: 'SKT', default_receivable_account: 'Debtors - SKT', default_cash_account: 'Cash - SKT' }]]),
  );
  erp.docs.set('Customer', new Map([['Meera Garments', { name: 'Meera Garments', customer_primary_address: 'Meera Garments-Billing' }]]));
  const prisma = {
    tenant: {
      findUnique: async ({ where }: { where: { tenantId: string } }) =>
        where.tenantId === 't1' ? { tenantId: 't1', erpCompany: CO, status: 'ACTIVE' } : null,
    },
  } as unknown as PrismaService;
  return { erp, svc: new SalesService(prisma, erp as unknown as ErpNextClient) };
}

describe('SalesService (Wrapper unit)', () => {
  it('creates Draft Sales Invoice (docstatus=0) then submits it (docstatus=1); idempotent repeat writes nothing', async () => {
    const { erp, svc } = makeService();
    const payload = {
      erpName: null,
      code: 'SINV-0001',
      customerErpName: 'Meera Garments',
      postingDate: '2026-12-16',
      paymentTerms: 'Net 30 Days',
      cgstAmount: 250,
      sgstAmount: 250,
      igstAmount: 0,
      status: 'DRAFT' as const,
      items: [{ itemCode: 'FAB-001', uom: 'Metre', qty: 100, rate: 100 }],
    };
    const draft = await svc.syncSalesInvoice('t1', payload);
    const draftDoc = erp.docs.get('Sales Invoice')?.get(draft.erpName);
    expect(draftDoc?.update_stock).toBe(0);
    expect(draftDoc?.docstatus).toBeUndefined();

    const sub = await svc.syncSalesInvoice('t1', { ...payload, erpName: draft.erpName, status: 'SUBMITTED' });
    expect(erp.docs.get('Sales Invoice')?.get(sub.erpName)?.docstatus).toBe(1);

    erp.writes = [];
    await svc.syncSalesInvoice('t1', { ...payload, erpName: sub.erpName, status: 'SUBMITTED' });
    expect(erp.writes).toEqual([]);
  });

  it('syncs Credit Note (is_return=1) Draft->Submit and Customer Payment Entry (Receive)', async () => {
    const { erp, svc } = makeService();
    const cnDraft = await svc.syncCreditNote('t1', {
      erpName: null,
      code: 'CN-0001',
      returnAgainstErpName: 'Sales Invoice-1',
      customerErpName: 'Meera Garments',
      postingDate: '2026-12-16',
      reason: 'Shade issue',
      cgstAmount: 25,
      sgstAmount: 25,
      igstAmount: 0,
      status: 'DRAFT',
      items: [{ itemCode: 'FAB-001', uom: 'Metre', qty: 10, rate: 100 }],
    });
    expect(erp.docs.get('Sales Invoice')?.get(cnDraft.erpName)?.is_return).toBe(1);

    const cnSub = await svc.syncCreditNote('t1', {
      erpName: cnDraft.erpName,
      code: 'CN-0001',
      returnAgainstErpName: 'Sales Invoice-1',
      customerErpName: 'Meera Garments',
      postingDate: '2026-12-16',
      reason: 'Shade issue',
      cgstAmount: 25,
      sgstAmount: 25,
      igstAmount: 0,
      status: 'SUBMITTED',
      items: [{ itemCode: 'FAB-001', uom: 'Metre', qty: 10, rate: 100 }],
    });
    expect(erp.docs.get('Sales Invoice')?.get(cnSub.erpName)?.docstatus).toBe(1);

    const pay = await svc.syncCustomerPayment('t1', {
      erpName: null,
      code: 'REC-0001',
      customerErpName: 'Meera Garments',
      postingDate: '2026-12-16',
      modeOfPayment: 'Bank Transfer',
      bankLedger: 'HDFC Main - SKT',
      amount: 9450,
      referenceNo: 'UTR654321',
      referenceDate: '2026-12-16',
      status: 'SUBMITTED',
      allocations: [{ invoiceErpName: 'Sales Invoice-1', allocatedAmount: 9450 }],
    });
    const payDoc = erp.docs.get('Payment Entry')?.get(pay.erpName);
    expect(payDoc?.payment_type).toBe('Receive');
    expect(payDoc?.docstatus).toBe(1);
  });
});
