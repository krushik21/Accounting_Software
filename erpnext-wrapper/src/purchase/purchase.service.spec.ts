import { describe, expect, it } from 'vitest';
import type { ErpNextClient } from '../erpnext/erpnext.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { FakeErpNext } from '../../test/support/fake-erpnext.js';
import { PurchaseService } from './purchase.service.js';

const CO = 'Shree Krishna Textiles';

function makeService() {
  const erp = new FakeErpNext();
  erp.docs.set(
    'Company',
    new Map([[CO, { name: CO, abbr: 'SKT', default_payable_account: 'Creditors - SKT', default_cash_account: 'Cash - SKT' }]]),
  );
  erp.docs.set('Supplier', new Map([['Ramesh Textiles', { name: 'Ramesh Textiles', supplier_primary_address: 'Ramesh Textiles-Billing' }]]));
  const prisma = {
    tenant: {
      findUnique: async ({ where }: { where: { tenantId: string } }) =>
        where.tenantId === 't1' ? { tenantId: 't1', erpCompany: CO, status: 'ACTIVE' } : null,
    },
  } as unknown as PrismaService;
  return { erp, svc: new PurchaseService(prisma, erp as unknown as ErpNextClient) };
}

describe('PurchaseService (Wrapper unit)', () => {
  it('creates Draft PI in ERPNext (docstatus=0), then submits it (docstatus=1); idempotent repeat writes nothing', async () => {
    const { erp, svc } = makeService();
    const draftPayload = {
      erpName: null,
      code: 'PINV-0001',
      supplierErpName: 'Ramesh Textiles',
      billNo: 'RT/2026/01',
      billDate: '2026-12-16',
      postingDate: '2026-12-16',
      paymentTerms: 'Net 30 Days',
      applyTds: true,
      tdsCategory: '194C - Individual/HUF',
      cgstAmount: 250,
      sgstAmount: 250,
      igstAmount: 0,
      status: 'DRAFT' as const,
      items: [{ itemCode: 'FAB-001', uom: 'Metre', qty: 100, rate: 100 }],
    };
    const draft = await svc.syncPurchaseInvoice('t1', draftPayload);
    const draftDoc = erp.docs.get('Purchase Invoice')?.get(draft.erpName);
    expect(draftDoc?.update_stock).toBe(0);
    expect(draftDoc?.disable_rounded_total).toBe(1);
    expect(draftDoc?.docstatus).toBeUndefined();

    const sub = await svc.syncPurchaseInvoice('t1', {
      ...draftPayload,
      erpName: draft.erpName,
      status: 'SUBMITTED',
    });
    const subDoc = erp.docs.get('Purchase Invoice')?.get(sub.erpName);
    expect(subDoc?.docstatus).toBe(1);
    expect(subDoc?.apply_tds).toBe(1);

    erp.writes = [];
    await svc.syncPurchaseInvoice('t1', {
      ...draftPayload,
      erpName: sub.erpName,
      status: 'SUBMITTED',
    });
    expect(erp.writes).toEqual([]);
  });

  it('reports the full bill value on a TDS bill, though ERPNext totals it after TDS', async () => {
    const { erp, svc } = makeService();
    erp.docs.set(
      'Purchase Invoice',
      new Map([['PI-1', { name: 'PI-1', docstatus: 1, net_total: 1000, grand_total: 900, taxes_and_charges_deducted: 100 }]]),
    );
    const got = await svc.syncPurchaseInvoice('t1', {
      erpName: 'PI-1', code: 'PINV-0009', supplierErpName: 'Ramesh Textiles', billNo: 'RT/9',
      billDate: '2026-12-16', postingDate: '2026-12-16', applyTds: true, tdsCategory: '194C',
      cgstAmount: 0, sgstAmount: 0, igstAmount: 0, status: 'SUBMITTED',
      items: [{ itemCode: 'FAB-001', uom: 'Metre', qty: 10, rate: 100 }],
    });
    expect(got).toMatchObject({ totalAmount: 1000, tdsAmount: 100 });
  });

  it('books reverse charge on the RCM accounts, and does not read it back as TDS or twice as GST', async () => {
    const { erp, svc } = makeService();
    const bill = {
      erpName: null, code: 'PINV-0010', supplierErpName: 'Ramesh Textiles', billNo: 'RT/10',
      billDate: '2026-12-16', postingDate: '2026-12-16', paymentTerms: null, applyTds: false,
      tdsCategory: null, isReverseCharge: true, cgstAmount: 90, sgstAmount: 90, igstAmount: 0,
      status: 'DRAFT' as const, items: [{ itemCode: 'FAB-001', uom: 'Metre', qty: 10, rate: 100 }],
    };
    const made = await svc.syncPurchaseInvoice('t1', bill);
    const doc = erp.docs.get('Purchase Invoice')!.get(made.erpName)!;
    expect(
      (doc.taxes as { account_head: string; tax_amount: number; add_deduct_tax?: string }[]).map(
        (t) => [t.account_head, t.tax_amount, t.add_deduct_tax ?? 'Add'],
      ),
    ).toEqual([
      ['Input Tax CGST - SKT', 90, 'Add'],
      ['Input Tax SGST - SKT', 90, 'Add'],
      ['Input Tax CGST RCM - SKT', 90, 'Deduct'],
      ['Input Tax SGST RCM - SKT', 90, 'Deduct'],
    ]);

    // as ERPNext totals it: the RCM lines cancel the GST, and count as "deducted" like TDS does
    Object.assign(doc, { net_total: 1000, grand_total: 980, taxes_and_charges_deducted: 200 });
    const got = await svc.syncPurchaseInvoice('t1', { ...bill, erpName: made.erpName });
    expect(got).toMatchObject({ cgstAmount: 90, sgstAmount: 90, tdsAmount: 20, totalAmount: 1000 });
  });

  it('cancels a submitted PI (docstatus=2) and deletes a draft that was cancelled before posting', async () => {
    const { erp, svc } = makeService();
    const payload = {
      erpName: null,
      code: 'PINV-0002',
      supplierErpName: 'Ramesh Textiles',
      billNo: 'RT/2026/02',
      billDate: '2026-12-16',
      postingDate: '2026-12-16',
      paymentTerms: null,
      applyTds: false,
      tdsCategory: null,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      items: [{ itemCode: 'FAB-001', uom: 'Metre', qty: 10, rate: 100 }],
    };
    const posted = await svc.syncPurchaseInvoice('t1', { ...payload, status: 'SUBMITTED' });
    await svc.syncPurchaseInvoice('t1', { ...payload, erpName: posted.erpName, status: 'CANCELLED' });
    expect(erp.docs.get('Purchase Invoice')?.get(posted.erpName)?.docstatus).toBe(2);

    const draft = await svc.syncPurchaseInvoice('t1', { ...payload, code: 'PINV-0003', billNo: 'RT/2026/03', status: 'DRAFT' });
    await svc.syncPurchaseInvoice('t1', { ...payload, code: 'PINV-0003', billNo: 'RT/2026/03', erpName: draft.erpName, status: 'CANCELLED' });
    expect(erp.docs.get('Purchase Invoice')?.has(draft.erpName)).toBe(false);
  });

  it('syncs Debit Note (is_return=1) and Supplier Payment Entry', async () => {
    const { erp, svc } = makeService();
    const dn = await svc.syncDebitNote('t1', {
      erpName: null,
      code: 'DN-0001',
      returnAgainstErpName: 'Purchase Invoice-1',
      supplierErpName: 'Ramesh Textiles',
      postingDate: '2026-12-16',
      reason: 'Damaged cloth',
      cgstAmount: 25,
      sgstAmount: 25,
      igstAmount: 0,
      status: 'SUBMITTED',
      items: [{ itemCode: 'FAB-001', uom: 'Metre', qty: 10, rate: 100 }],
    });
    const dnDoc = erp.docs.get('Purchase Invoice')?.get(dn.erpName);
    expect(dnDoc?.is_return).toBe(1);
    expect(dnDoc?.docstatus).toBe(1);

    const pay = await svc.syncSupplierPayment('t1', {
      erpName: null,
      code: 'PAY-0001',
      supplierErpName: 'Ramesh Textiles',
      postingDate: '2026-12-16',
      modeOfPayment: 'Bank Transfer',
      bankLedger: 'HDFC Main - SKT',
      amount: 9450,
      referenceNo: 'UTR123456',
      referenceDate: '2026-12-16',
      status: 'SUBMITTED',
      allocations: [{ invoiceErpName: 'Purchase Invoice-1', allocatedAmount: 9450 }],
    });
    const payDoc = erp.docs.get('Payment Entry')?.get(pay.erpName);
    expect(payDoc?.payment_type).toBe('Pay');
    expect(payDoc?.docstatus).toBe(1);
  });

  it('creates nothing when asked to cancel what was never posted', async () => {
    const { erp, svc } = makeService();
    const common = {
      erpName: null, supplierErpName: 'Ramesh Textiles', postingDate: '2026-12-16',
      status: 'CANCELLED' as const,
    };
    const tax = { cgstAmount: 0, sgstAmount: 0, igstAmount: 0 };
    const items = [{ itemCode: 'FAB-001', uom: 'Metre', qty: 1, rate: 100 }];
    const pay = await svc.syncSupplierPayment('t1', {
      ...common, code: 'PAY-9', modeOfPayment: 'Cash', amount: 100,
      allocations: [{ invoiceErpName: 'PINV-9', allocatedAmount: 100 }],
    }, 'app-9');
    const bill = await svc.syncPurchaseInvoice('t1', {
      ...common, ...tax, code: 'PINV-9', billNo: 'RT/9', billDate: '2026-12-16', applyTds: false,
      tdsCategory: null, items,
    }, 'app-10');
    const note = await svc.syncDebitNote('t1', {
      ...common, ...tax, code: 'DN-9', returnAgainstErpName: 'PINV-9', items,
    }, 'app-11');
    expect([pay.erpName, bill.erpName, note.erpName]).toEqual(['', '', '']);
    expect(erp.writes).toEqual([]);
  });
});
