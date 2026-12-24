import { describe, expect, it } from 'vitest';
import { financialYear } from '../erpnext/opening.js';
import { withoutDocuments } from './reports.service.js';

describe('opening bills', () => {
  it('leaves them out of a register and its total line', () => {
    const report = {
      columns: [{ fieldname: 'voucher_no' }, { fieldname: 'grand_total' }],
      result: [{ voucher_no: 'A', grand_total: 1000 }, { voucher_no: 'OLD', grand_total: 400 }, ['Total', 1400]],
    };
    expect(withoutDocuments(report, new Set(['OLD'])).result).toEqual([
      { voucher_no: 'A', grand_total: 1000 },
      ['Total', 1000],
    ]);
  });

  it('knows which April to March year a date is in', () => {
    expect(financialYear('2026-02-10')).toEqual({ name: '2025-2026', start: '2025-04-01', end: '2026-03-31' });
  });
});
