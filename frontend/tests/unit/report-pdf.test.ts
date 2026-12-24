import { describe, expect, it } from 'vitest';
import { buildPdf, pdfCell } from '@/features/reports/pdf';

const heading = { company: 'Neel Fabrics', gstin: '24AAACR5055K1ZD', report: 'Sales register', period: '1 Apr 2026 to 31 Mar 2027' };

describe('report PDF', () => {
  it('writes amounts the Indian way, without the rupee sign the font lacks', () => {
    expect(pdfCell({ h: 'Total', money: true }, 567750)).toBe('5,67,750.00');
    expect(pdfCell({ h: 'Qty', num: true }, 12.5)).toBe('12.5');
    expect(pdfCell({ h: 'Note' }, 'Paid ₹5')).toBe('Paid Rs.5');
    expect(pdfCell({ h: 'Total', money: true }, null)).toBe('');
  });

  it('runs long tables over several numbered pages', async () => {
    const rows = Array.from({ length: 120 }, (_, i) => [`SINV-${i}`, i]);
    const doc = await buildPdf(heading, {
      columns: [{ h: 'Invoice' }, { h: 'Total', money: true }],
      rows,
      bold: new Set([119]),
    });
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
  });
});
