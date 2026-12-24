import type { JournalFields } from './journals-api';

/**
 * Works out what to pay the government: input tax credit is set off against the GST on sales in
 * the order the law gives (CGST Act s.49, 49A, rule 88A), and the rest is paid from cash or bank.
 * IGST credit goes first; CGST and SGST credit never pay each other; reverse charge is cash only.
 */

const HEADS = ['IGST', 'CGST', 'SGST'] as const;
type Head = (typeof HEADS)[number];

export interface Balance {
  account: string;
  /** Debit minus credit, in rupees. */
  amount: number;
}

export interface SetOffRow {
  head: Head;
  due: number;
  /** Paid out of input tax credit, of any head. */
  fromCredit: number;
  inCash: number;
  reverseCharge: number;
  creditLeft: number;
}

/** `Input Tax CGST RCM - ABC` is read as input, CGST, reverse charge. */
function read(account: string) {
  const m = /^(Input|Output) Tax (IGST|CGST|SGST)( RCM)? - /.exec(account);
  return m ? { side: m[1] as 'Input' | 'Output', head: m[2] as Head, rcm: !!m[3] } : null;
}

const paise = (n: number) => Math.round(n * 100);

export function setOff(balances: Balance[]) {
  const zero = () => ({ IGST: 0, CGST: 0, SGST: 0 });
  const credit = zero();
  const due = zero();
  const reverse = zero();
  const output: { account: string; head: Head; amount: number }[] = [];
  const payable: { account: string; head: Head; amount: number }[] = [];
  const itc: { account: string; head: Head; amount: number }[] = [];
  for (const b of balances) {
    const a = read(b.account);
    const amount = paise(b.amount);
    if (!a || !amount) continue;
    const row = { account: b.account, head: a.head, amount };
    if (a.side === 'Output') {
      output.push(row);
      due[a.head] -= amount;
    } else if (a.rcm) {
      // the books carry what we owe under reverse charge as a credit here
      if (amount < 0) {
        payable.push(row);
        reverse[a.head] -= amount;
      }
    } else if (amount > 0) {
      itc.push(row);
      credit[a.head] += amount;
    }
  }

  const left = { ...credit };
  const owed = { IGST: Math.max(0, due.IGST), CGST: Math.max(0, due.CGST), SGST: Math.max(0, due.SGST) };
  const open = { ...owed };
  const spend = (from: Head, to: Head, most = Infinity) => {
    const amount = Math.max(0, Math.min(left[from], open[to], most));
    left[from] -= amount;
    open[to] -= amount;
  };
  spend('IGST', 'IGST');
  // IGST credit is used up before the others: first where the head's own credit falls short
  spend('IGST', 'CGST', open.CGST - left.CGST);
  spend('IGST', 'SGST', open.SGST - left.SGST);
  spend('IGST', 'CGST');
  spend('IGST', 'SGST');
  spend('CGST', 'CGST');
  spend('CGST', 'IGST');
  spend('SGST', 'SGST');
  spend('SGST', 'IGST');

  const rows: SetOffRow[] = HEADS.map((head) => ({
    head,
    due: owed[head] / 100,
    fromCredit: (owed[head] - open[head]) / 100,
    inCash: open[head] / 100,
    reverseCharge: reverse[head] / 100,
    creditLeft: left[head] / 100,
  }));
  const cash = HEADS.reduce((t, h) => t + open[h] + reverse[h], 0) / 100;

  const lines: { account: string; debit: number; credit: number }[] = [];
  const line = (account: string, amount: number) => {
    if (amount)
      lines.push({ account, debit: amount > 0 ? amount / 100 : 0, credit: amount < 0 ? -amount / 100 : 0 });
  };
  // a head where returns outweigh sales is left as it is, to reduce a later payment
  for (const r of output) if (due[r.head] > 0) line(r.account, -r.amount);
  for (const r of payable) line(r.account, -r.amount);
  for (const head of HEADS) {
    let used = credit[head] - left[head];
    for (const r of itc.filter((x) => x.head === head)) {
      const part = Math.min(used, r.amount);
      line(r.account, -part);
      used -= part;
    }
  }
  return { rows, cash, lines };
}

export function gstPaymentEntry(input: {
  paidOn: string;
  upTo: string;
  balances: Balance[];
  bankAccount: string;
  referenceNo: string;
}): JournalFields | null {
  const { lines, cash } = setOff(input.balances);
  if (!lines.length || (cash && !input.bankAccount)) return null;
  if (cash) lines.push({ account: input.bankAccount, debit: 0, credit: cash });
  return {
    postingDate: input.paidOn,
    kind: 'GST_PAYMENT',
    narration: `GST for dues up to ${input.upTo}`,
    referenceNo: input.referenceNo,
    referenceDate: '',
    lines: lines.map((l) => ({
      account: l.account,
      debit: l.debit ? l.debit.toFixed(2) : '',
      credit: l.credit ? l.credit.toFixed(2) : '',
      note: '',
    })),
  };
}

/** The balances after entries the trial balance on that date does not include. */
export function addLines(
  balances: Balance[],
  lines: { account: string; debit: number; credit: number }[],
): Balance[] {
  const by = new Map(balances.map((b) => [b.account, paise(b.amount)]));
  for (const l of lines) by.set(l.account, (by.get(l.account) ?? 0) + paise(l.debit) - paise(l.credit));
  return [...by].map(([account, amount]) => ({ account, amount: amount / 100 }));
}
