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
  it('syncs Purchase Invoice with update_stock=0, GST taxes, TDS, and submits; idempotent repeat writes nothing', async () => {
    const { erp, svc } = makeService();
    const res = await svc.syncPurchaseInvoice('t1', {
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
      status: 'SUBMITTED',
      items: [{ itemCode: 'FAB-001', uom: 'Metre', qty: 100, rate: 100 }],
    });
    const doc = erp.docs.get('Purchase Invoice')?.get(res.erpName);
    expect(doc?.update_stock).toBe(0);
    expect(doc?.docstatus).toBe(1);
    expect(doc?.apply_tds).toBe(1);

    erp.writes = [];
    await svc.syncPurchaseInvoice('t1', {
      erpName: res.erpName,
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
      status: 'SUBMITTED',
      items: [{ itemCode: 'FAB-001', uom: 'Metre', qty: 100, rate: 100 }],
    });
    expect(erp.writes).toEqual([]);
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
});
