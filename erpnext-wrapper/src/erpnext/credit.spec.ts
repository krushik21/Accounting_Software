import { describe, expect, it, vi } from 'vitest';
import { applyCredit, locateCredit, splitCredit, syncTdsOnly } from './credit.js';
import type { ErpNextClient } from './erpnext.client.js';

const run = async (type: 'Customer' | 'Supplier') => {
  const insertDoc = vi.fn(async (_d: string, _b: Record<string, unknown>) => ({ name: 'JE-1' }));
  const erp = { insertDoc, updateDoc: vi.fn(async () => ({})) } as unknown as ErpNextClient;
  await applyCredit(erp, {
    company: 'Mine',
    postingDate: '2026-12-24',
    party: { type, name: 'P' },
    account: 'Dues - M',
    allocations: [
      { invoiceErpName: 'NEW', allocatedAmount: 100 },
      { invoiceErpName: 'OLD', allocatedAmount: -100 },
    ],
    remarks: 'r',
    submit: true,
  });
  return insertDoc.mock.calls[0]![1] as { voucher_type: string; accounts: Record<string, unknown>[] };
};

describe('applyCredit', () => {
  it('credits the invoice being settled and debits the one holding the credit', async () => {
    const body = await run('Customer');
    expect(body.voucher_type).toBe('Credit Note');
    expect(body.accounts[0]).toMatchObject({ reference_name: 'NEW', credit_in_account_currency: 100 });
    expect(body.accounts[1]).toMatchObject({ reference_name: 'OLD', debit_in_account_currency: 100 });
  });

  it('is the other way round for a supplier', async () => {
    const body = await run('Supplier');
    expect(body.voucher_type).toBe('Debit Note');
    expect(body.accounts[0]).toMatchObject({ reference_name: 'NEW', debit_in_account_currency: 100 });
    expect(body.accounts[1]).toMatchObject({ reference_name: 'OLD', credit_in_account_currency: 100 });
  });
});

describe('splitCredit', () => {
  it('lets the credit settle first and leaves the rest, and any TDS, to the money', () => {
    const { credit, money } = splitCredit([
      { invoiceErpName: 'A', allocatedAmount: 150, tdsAmount: 2 },
      { invoiceErpName: 'B', allocatedAmount: 300 },
      { invoiceErpName: 'OLD', allocatedAmount: -200 },
    ]);
    expect(credit).toEqual([
      { invoiceErpName: 'A', allocatedAmount: 150 },
      { invoiceErpName: 'B', allocatedAmount: 50 },
      { invoiceErpName: 'OLD', allocatedAmount: -200 },
    ]);
    expect(money).toEqual([
      { invoiceErpName: 'A', allocatedAmount: 0, tdsAmount: 2 },
      { invoiceErpName: 'B', allocatedAmount: 250 },
    ]);
  });
});

describe('locateCredit', () => {
  it('takes the credit from the note ERPNext left open, and settles what the bill still shows', async () => {
    const erp = {
      getDoc: vi.fn(async () => ({ name: 'BILL', outstanding_amount: 600 })),
      listDocs: vi.fn(async () => [{ name: 'NOTE', outstanding_amount: -1000 }]),
    } as unknown as ErpNextClient;
    const out = await locateCredit(erp, 'Sales Invoice', [
      { invoiceErpName: 'NEW', allocatedAmount: 400 },
      { invoiceErpName: 'BILL', allocatedAmount: -400 },
    ]);
    expect(out).toEqual([
      { invoiceErpName: 'NEW', allocatedAmount: 400 },
      { invoiceErpName: 'BILL', allocatedAmount: 600 },
      { invoiceErpName: 'NOTE', allocatedAmount: -1000 },
    ]);
  });
});

describe('syncTdsOnly', () => {
  const input = {
    company: 'Mine',
    abbr: 'M',
    account: 'Debtors - M',
    customer: 'C',
    postingDate: '2026-12-24',
    allocations: [
      { invoiceErpName: 'A', allocatedAmount: 0, tdsAmount: 100 },
      { invoiceErpName: 'B', allocatedAmount: 0 },
    ],
    code: 'REC-1',
    status: 'SUBMITTED',
  };

  it('moves the TDS off the invoice without any money', async () => {
    const insertDoc = vi.fn(async (_d: string, _b: Record<string, unknown>) => ({ name: 'JE-1' }));
    const updateDoc = vi.fn(async () => ({}));
    const erp = { insertDoc, updateDoc } as unknown as ErpNextClient;
    expect(await syncTdsOnly(erp, input)).toEqual({ erpName: 'JE-1' });
    expect(insertDoc.mock.calls[0]![1]['accounts']).toEqual([
      { account: 'TDS Receivable - M', debit_in_account_currency: 100 },
      expect.objectContaining({ reference_name: 'A', credit_in_account_currency: 100 }),
    ]);
    expect(updateDoc).toHaveBeenCalledWith('Journal Entry', 'JE-1', { docstatus: 1 });
  });

  it('cancels the entry it made', async () => {
    const updateDoc = vi.fn(async () => ({}));
    const erp = {
      getDoc: vi.fn(async () => ({ name: 'JE-1', docstatus: 1 })),
      updateDoc,
    } as unknown as ErpNextClient;
    await syncTdsOnly(erp, { ...input, status: 'CANCELLED', erpName: 'JE-1' });
    expect(updateDoc).toHaveBeenCalledWith('Journal Entry', 'JE-1', { docstatus: 2 });
  });
});
