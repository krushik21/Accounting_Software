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

  describe('sent again after the reply was lost (no ERPNext name known)', () => {
    const invoice = {
      erpName: null,
      code: 'SINV-0009',
      customerErpName: 'Meera Garments',
      postingDate: '2026-12-16',
      cgstAmount: 250,
      sgstAmount: 250,
      igstAmount: 0,
      status: 'SUBMITTED' as const,
      items: [{ itemCode: 'FAB-001', uom: 'Metre', qty: 100, rate: 100 }],
    };
    const count = (erp: FakeErpNext, doctype: string) => erp.docs.get(doctype)?.size ?? 0;

    it('uses the invoice already posted instead of making a second one', async () => {
      const { erp, svc } = makeService();
      const first = await svc.syncSalesInvoice('t1', invoice, 'id-1');
      erp.writes = [];
      const again = await svc.syncSalesInvoice('t1', invoice, 'id-1');
      expect(again.erpName).toBe(first.erpName);
      expect(erp.writes).toEqual([]);
      expect(count(erp, 'Sales Invoice')).toBe(1);
    });

    it('replaces a draft left half way, with what the user has now', async () => {
      const { erp, svc } = makeService();
      await svc.syncSalesInvoice('t1', { ...invoice, status: 'DRAFT' as never }, 'id-1');
      await svc.syncSalesInvoice(
        't1',
        { ...invoice, items: [{ ...invoice.items[0]!, qty: 40 }] },
        'id-1',
      );
      const docs = [...erp.docs.get('Sales Invoice')!.values()];
      expect(docs).toHaveLength(1);
      expect(docs[0]).toMatchObject({ docstatus: 1, items: [{ qty: 40 }] });
    });

    it('keeps another document with the same code but a different app id apart', async () => {
      const { erp, svc } = makeService();
      await svc.syncSalesInvoice('t1', invoice, 'id-1');
      await svc.syncSalesInvoice('t1', invoice, 'id-2');
      expect(count(erp, 'Sales Invoice')).toBe(2);
    });

    it('does the same for a payment', async () => {
      const { erp, svc } = makeService();
      const payment = {
        erpName: null,
        code: 'RCPT-0001',
        customerErpName: 'Meera Garments',
        postingDate: '2026-12-16',
        modeOfPayment: 'Cash',
        amount: 500,
        status: 'SUBMITTED' as const,
        allocations: [],
      };
      const first = await svc.syncCustomerPayment('t1', payment, 'id-3');
      expect(await svc.syncCustomerPayment('t1', payment, 'id-3')).toEqual(first);
      expect(count(erp, 'Payment Entry')).toBe(1);
    });
  });

  it('creates nothing when asked to cancel what was never posted', async () => {
    const { erp, svc } = makeService();
    const common = {
      erpName: null, customerErpName: 'Meera Garments', postingDate: '2026-12-16',
      status: 'CANCELLED' as const,
    };
    const tax = { cgstAmount: 0, sgstAmount: 0, igstAmount: 0 };
    const items = [{ itemCode: 'FAB-001', uom: 'Metre', qty: 1, rate: 100 }];
    const pay = await svc.syncCustomerPayment('t1', {
      ...common, code: 'REC-9', modeOfPayment: 'Cash', amount: 100,
      allocations: [{ invoiceErpName: 'SINV-9', allocatedAmount: 100 }],
    }, 'app-9');
    const inv = await svc.syncSalesInvoice('t1', { ...common, ...tax, code: 'SINV-9', items }, 'app-10');
    const note = await svc.syncCreditNote('t1', {
      ...common, ...tax, code: 'CN-9', returnAgainstErpName: 'SINV-9', items,
    }, 'app-11');
    expect([pay.erpName, inv.erpName, note.erpName]).toEqual(['', '', '']);
    expect(erp.writes).toEqual([]);
  });
});
