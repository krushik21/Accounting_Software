import { describe, expect, it } from 'vitest';
import { gstr1Documents, gstr1Hsn, toReportTable, tdsDeductions, tdsReceivable, tdsByJournal } from './format.js';

describe('report format', () => {
  it('gives every column as an object and every row by field name', () => {
    const table = toReportTable({
      columns: [
        'Date:Date:90',
        { fieldname: 'voucher_no', label: 'Voucher', fieldtype: 'Link', width: 100 },
        { fieldname: 'amount', fieldtype: 'Currency', hidden: 1 },
      ],
      result: [{ '0': '2026-12-01', voucher_no: 'A', indent: 1 }, ['Total', null, 5], 'x'],
    });
    expect(table).toEqual({
      columns: [
        { fieldname: '0', label: 'Date', fieldtype: 'Date' },
        { fieldname: 'voucher_no', label: 'Voucher', fieldtype: 'Link' },
        { fieldname: 'amount', label: 'amount', fieldtype: 'Currency', hidden: true },
      ],
      result: [
        { '0': '2026-12-01', voucher_no: 'A', indent: 1 },
        { '0': 'Total', voucher_no: null, amount: 5 },
      ],
      documentColumn: 'voucher_no',
    });
  });

  it('adds up one GSTR-1 line per document, a credit note as an amount', () => {
    const line = (invoice_no: string, posting_date: string, v: number, over = {}) => ({
      invoice_no,
      posting_date,
      customer_name: 'Meera',
      taxable_value: v,
      cgst_amount: 0,
      sgst_amount: 0,
      igst_amount: 0,
      total_amount: v,
      ...over,
    });
    const docs = gstr1Documents({
      columns: [],
      result: [
        line('CN', '2026-12-02', -0.1, { is_return: 1 }),
        line('CN', '2026-12-02', -0.2, { is_return: 1 }),
        line('INV', '2026-12-01', 100, { billing_address_gstin: '24X' }),
        ['Total'],
      ],
    });
    expect(docs.map((d) => [d.ref, d.total, d.isReturn, d.customerGstin])).toEqual([
      ['INV', 100, false, '24X'],
      ['CN', 0.3, true, null],
    ]);
  });

  it('has one HSN line for a code and unit', () => {
    const l = {
      hsn_code: '5208',
      description: 'Cotton',
      uom: 'Meter',
      quantity: 1.5,
      total_taxable_value: 10,
      total_cgst_amount: 1,
      total_sgst_amount: 1,
      total_igst_amount: 0,
    };
    expect(gstr1Hsn({ columns: [], result: [l, l] })).toMatchObject([
      { hsnCode: '5208', totalQty: 3, taxableValue: 20, cgst: 2 },
    ]);
  });
});

describe('TDS from the books', () => {
  const row = (over: Record<string, unknown>) => ({
    withholding_name: 'PAY-1',
    withholding_doctype: 'Payment Entry',
    tax_withholding_category: 'Professional',
    transaction_date: '2026-12-01',
    party_name: 'Verma',
    tax_id: 'AAACV2222P',
    total_amount: 0,
    tax_amount: 0,
    ...over,
  });

  it('puts the split parts of an advance back together under the payment', () => {
    const lines = tdsDeductions({
      columns: [],
      result: [
        row({ total_amount: 60000, tax_amount: 6000, supplier_invoice_no: 'B-1' }),
        row({ total_amount: 40000, tax_amount: 4000 }),
        row({
          withholding_name: 'PINV-1',
          withholding_doctype: 'Purchase Invoice',
          supplier_invoice_no: 'B-1',
          total_amount: 50000,
          tax_amount: 5000,
        }),
        ['Total', '', 15000],
      ],
    });
    expect(lines.map((l) => [l.ref, l.supplierBillNo, l.taxableValue, l.tdsAmount])).toEqual([
      ['PAY-1', null, 100000, 10000],
      ['PINV-1', 'B-1', 50000, 5000],
    ]);
  });

  it('takes what a journal voucher added to TDS Payable, not what it paid off', () => {
    const gl = (voucher_no: string, debit: number, credit: number) => ({
      voucher_no, posting_date: '2026-12-01', debit, credit,
    });
    expect(tdsByJournal([gl('JV-1', 0, 600), gl('JV-2', 900, 0)])).toEqual([
      { ref: 'JV-1', postingDate: '2026-12-01', tdsAmount: 600 },
    ]);
  });

  it('counts what was added to TDS Receivable, not what cleared it', () => {
    const gl = (voucher_no: string, debit: number, credit: number) => ({
      voucher_no,
      posting_date: '2026-12-01',
      debit,
      credit,
    });
    expect(tdsReceivable([gl('REC-1', 600, 0), gl('REC-1', 400, 0), gl('JV-1', 0, 900)])).toEqual([
      { ref: 'REC-1', postingDate: '2026-12-01', tdsAmount: 1000 },
    ]);
  });
});
