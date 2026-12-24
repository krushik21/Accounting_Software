import { describe, expect, it } from 'vitest';
import { addLines, gstPaymentEntry, setOff } from '@/features/journals/gst-payment';

const bal = (account: string, amount: number) => ({ account: `${account} - X`, amount });
const by = (balances: ReturnType<typeof bal>[]) =>
  Object.fromEntries(setOff(balances).rows.map((r) => [r.head, r]));

describe('GST set-off', () => {
  it('uses IGST credit first, where own credit falls short', () => {
    const r = by([
      bal('Output Tax CGST', -100),
      bal('Output Tax SGST', -100),
      bal('Input Tax IGST', 80),
      bal('Input Tax CGST', 100),
    ]);
    expect(r.SGST).toMatchObject({ fromCredit: 80, inCash: 20 });
    expect(r.CGST).toMatchObject({ fromCredit: 100, inCash: 0, creditLeft: 0 });
  });

  it('never pays SGST with CGST credit', () => {
    const r = by([bal('Output Tax SGST', -50), bal('Input Tax CGST', 90)]);
    expect(r.SGST).toMatchObject({ inCash: 50 });
    expect(r.CGST).toMatchObject({ creditLeft: 90 });
  });

  it('pays reverse charge in cash even when credit is left', () => {
    const r = setOff([bal('Input Tax IGST RCM', -30), bal('Input Tax IGST', 30)]);
    expect(r.cash).toBe(30);
    expect(r.lines.map((l) => l.account)).toEqual(['Input Tax IGST RCM - X']);
  });

  it('writes a balanced entry that clears what was due', () => {
    const balances = [bal('Output Tax IGST', -100.1), bal('Input Tax SGST', 40.05)];
    const entry = gstPaymentEntry({
      paidOn: '2026-12-20',
      upTo: '2026-11-30',
      balances,
      bankAccount: 'Bank - X',
      referenceNo: '',
    })!;
    expect(entry.lines).toEqual([
      { account: 'Output Tax IGST - X', debit: '100.10', credit: '', note: '' },
      { account: 'Input Tax SGST - X', debit: '', credit: '40.05', note: '' },
      { account: 'Bank - X', debit: '', credit: '60.05', note: '' },
    ]);
    const paid = entry.lines.map((l) => ({
      account: l.account,
      debit: Number(l.debit),
      credit: Number(l.credit),
    }));
    expect(setOff(addLines(balances, paid)).lines).toEqual([]);
  });
});
