import { describe, expect, it, vi } from 'vitest';
import { applyRateNote, locateCredit, undoRateNote } from './credit.js';
import type { ErpNextClient } from './erpnext.client.js';
import { extraLedgers, extraOn, syncNoMoney } from './settle.js';

type Doc = Record<string, unknown>;
const fake = (docs: Record<string, Doc> = {}) => {
  const erp = {
    getDoc: vi.fn(async (_t: string, name: string) => docs[name] ?? null),
    insertDoc: vi.fn(async (_t: string, _b: Doc) => ({ name: 'JE-1' })),
    updateDoc: vi.fn(async (_t: string, _n: string, _p: Doc) => ({})),
    deleteDoc: vi.fn(async () => {}),
    listDocs: vi.fn(async () => [] as { name: string }[]),
  };
  return { erp, client: erp as unknown as ErpNextClient };
};
const inserted = (erp: ReturnType<typeof fake>['erp'], type: string) =>
  erp.insertDoc.mock.calls.filter((c) => c[0] === type).map((c) => c[1]);

describe('kasar and cash discount', () => {
  const lines = [
    { invoiceErpName: 'A', allocatedAmount: 100, tdsAmount: 1, kasarAmount: 0.1 },
    { invoiceErpName: 'B', allocatedAmount: 100, kasarAmount: 0.2, discountAmount: 2 },
  ];

  it('adds up what settles without money, per ledger, making missing ledgers', async () => {
    const { erp, client } = fake();
    expect(extraOn(lines[0]!)).toBe(1.1);
    expect(await extraLedgers(client, 'Mine', 'M', lines)).toEqual([
      { account: 'TDS Receivable - M', amount: 1 },
      { account: 'Kasar - M', amount: 0.3 },
      { account: 'Cash Discount - M', amount: 2 },
    ]);
    expect(inserted(erp, 'Account').map((a) => a.account_name)).toEqual([
      'TDS Receivable',
      'Kasar',
      'Cash Discount',
    ]);
  });

  it.each([
    ['Customer', 'debit_in_account_currency', 'credit_in_account_currency', 'Sales Invoice'],
    ['Supplier', 'credit_in_account_currency', 'debit_in_account_currency', 'Purchase Invoice'],
  ] as const)('posts a no-money %s write-off the right way round', async (type, ledgerSide, partySide, ref) => {
    const { erp, client } = fake();
    await syncNoMoney(client, {
      company: 'Mine',
      abbr: 'M',
      account: 'Dues - M',
      party: { type, name: 'P' },
      postingDate: '2026-12-25',
      allocations: [{ invoiceErpName: 'A', allocatedAmount: 0, kasarAmount: 30 }],
      code: 'X-1',
      status: 'SUBMITTED',
    });
    const je = inserted(erp, 'Journal Entry')[0] as { accounts: Doc[] };
    expect(je.accounts[0]).toMatchObject({ account: 'Kasar - M', [ledgerSide]: 30 });
    expect(je.accounts[1]).toMatchObject({ reference_type: ref, reference_name: 'A', [partySide]: 30 });
    expect(erp.updateDoc).toHaveBeenCalledWith('Journal Entry', 'JE-1', { docstatus: 1 });
  });
});

describe('rate-difference notes', () => {
  const opts = {
    noteErpName: 'NOTE',
    billErpName: 'BILL',
    company: 'Mine',
    postingDate: '2026-12-25',
    party: { type: 'Customer' as const, name: 'P' },
    account: 'Dues - M',
    remarks: 'r',
  };

  it('sets the note against the bill, only as far as the bill still owes', async () => {
    const { erp, client } = fake({
      NOTE: { docstatus: 1, outstanding_amount: -500 },
      BILL: { outstanding_amount: 300 },
    });
    await applyRateNote(client, 'Sales Invoice', opts);
    const je = inserted(erp, 'Journal Entry')[0] as { accounts: Doc[] };
    expect(je.accounts[0]).toMatchObject({ reference_name: 'BILL', credit_in_account_currency: 300 });
    expect(je.accounts[1]).toMatchObject({ reference_name: 'NOTE', debit_in_account_currency: 300 });
  });

  it('does nothing for a paid bill or a note already set against it (safe to repeat)', async () => {
    for (const docs of [
      { NOTE: { docstatus: 1, outstanding_amount: -500 }, BILL: { outstanding_amount: 0 } },
      { NOTE: { docstatus: 1, outstanding_amount: 0 }, BILL: { outstanding_amount: 300 } },
      { NOTE: { docstatus: 0, outstanding_amount: -500 }, BILL: { outstanding_amount: 300 } },
    ]) {
      const { erp, client } = fake(docs);
      await applyRateNote(client, 'Sales Invoice', opts);
      expect(erp.insertDoc).not.toHaveBeenCalled();
    }
  });

  it('takes the note off the bill before it is cancelled', async () => {
    const { erp, client } = fake();
    erp.listDocs.mockResolvedValue([{ name: 'JE-9' }, { name: 'JE-9' }]);
    await undoRateNote(client, 'Mine', 'NOTE');
    expect(erp.updateDoc.mock.calls).toEqual([['Journal Entry', 'JE-9', { docstatus: 2 }]]);
  });

  it('finds credit that is still on a rate note of the bill', async () => {
    const { client } = fake({
      BILL: { name: 'BILL', outstanding_amount: 0 },
      NOTE: { name: 'NOTE', outstanding_amount: -200 },
    });
    expect(
      await locateCredit(client, 'Sales Invoice', [
        { invoiceErpName: 'BILL', allocatedAmount: -200, noteErpNames: ['NOTE'] },
      ]),
    ).toEqual([{ invoiceErpName: 'NOTE', allocatedAmount: -200 }]);
  });
});
