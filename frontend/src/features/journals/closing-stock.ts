import type { JournalFields } from './journals-api';

/** What the books hold in one account on a date, out of the trial balance. */
export function bookBalance(rows: unknown[], account: string): number {
  const row = (rows as { account?: unknown; closing_debit?: number; closing_credit?: number }[]).find(
    (r) => r?.account === account,
  );
  return (Math.round(Number(row?.closing_debit ?? 0) * 100) - Math.round(Number(row?.closing_credit ?? 0) * 100)) / 100;
}

/**
 * The entry that brings the stock account to the value of the goods on the shelf. Less than the
 * books say: the difference was used or sold, so it becomes a cost. More: the cost comes back.
 */
export function closingStockEntry(input: {
  date: string;
  counted: number;
  book: number;
  stockAccount: string;
  costAccount: string;
}): JournalFields | null {
  const change = (Math.round(input.counted * 100) - Math.round(input.book * 100)) / 100;
  if (!change) return null;
  const amount = Math.abs(change).toFixed(2);
  const line = (account: string, debit: boolean) => ({
    account,
    debit: debit ? amount : '',
    credit: debit ? '' : amount,
    note: '',
  });
  return {
    postingDate: input.date,
    kind: 'JOURNAL',
    narration: `Closing stock as on ${input.date}`,
    referenceNo: '',
    referenceDate: '',
    lines: [line(input.stockAccount, change > 0), line(input.costAccount, change < 0)],
  };
}
