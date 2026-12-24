import { describe, expect, it } from 'vitest';
import { gstr1Documents, gstr1Hsn, toReportTable } from './format.js';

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
