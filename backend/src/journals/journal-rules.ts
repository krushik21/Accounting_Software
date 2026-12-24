import type { Account } from '../accounts/accounts.service.js';
import type { ErrorDetail } from '../common/error-codes.js';
import type { JournalLineDto, Kind } from './dto/journals.dto.js';

export interface CheckedLine {
  lineNo: number;
  accountName: string;
  accountType: string;
  rootType: string;
  debit: number;
  credit: number;
  note: string | null;
}

/** Money is compared in paise, so that 0.1 + 0.2 equals 0.3. */
const paise = (n: number) => Math.round(n * 100);

const isProfitAndLoss = (l: { rootType: string }) =>
  l.rootType === 'Income' || l.rootType === 'Expense';

const GST = /gst|input tax|output tax/i;
const NOT_IN_OPENING = ['Receivable', 'Payable', 'Cash', 'Bank', 'Stock'];

/** What is wrong with the lines of a journal; empty when nothing is. */
export function checkLines(kind: Kind, lines: JournalLineDto[], accounts: Account[]) {
  const byName = new Map(accounts.map((a) => [a.name, a]));
  const problems: ErrorDetail[] = [];
  const checked: CheckedLine[] = [];
  lines.forEach((line, i) => {
    const debit = line.debit ?? 0;
    const credit = line.credit ?? 0;
    const wrong = (issue: string) =>
      problems.push({ field: `lines.${i}`, issue: `Line ${i + 1}: ${issue}` });
    if (debit > 0 === credit > 0) wrong('give a debit or a credit, not both');
    const a = byName.get(line.account);
    if (!a) return wrong(`account "${line.account}" was not found`);
    if (a.isGroup) wrong(`"${a.label}" is a group: choose an account inside it`);
    if (a.disabled) wrong(`"${a.label}" is disabled`);
    if (a.accountType === 'Receivable' || a.accountType === 'Payable')
      wrong(`"${a.label}" needs a customer or supplier: use a bill or a payment`);
    // the GST balance brought from the old books is the one GST figure entered by hand
    if (kind !== 'OPENING' && a.accountType === 'Tax' && GST.test(a.label))
      wrong(`"${a.label}" is a GST account: enter it through a bill`);
    if (kind === 'CONTRA' && a.accountType !== 'Cash' && a.accountType !== 'Bank')
      wrong('a contra entry moves money between cash and bank only');
    if (kind === 'OPENING') {
      if (NOT_IN_OPENING.includes(a.accountType))
        wrong(`enter the opening "${a.label}" on the Opening Balances page`);
    } else if (a.accountType === 'Temporary') {
      wrong(`"${a.label}" is only for opening entries`);
    }
    checked.push({
      lineNo: i + 1,
      accountName: a.name,
      accountType: a.accountType,
      rootType: a.rootType,
      debit,
      credit,
      note: line.note?.trim() || null,
    });
  });
  // the books take income and expense so far as an ordinary entry, so it cannot share one with
  // balances, which go in as opening figures
  if (kind === 'OPENING') {
    const own = checked.filter((l) => l.accountType !== 'Temporary');
    if (own.some(isProfitAndLoss) && !own.every(isProfitAndLoss))
      problems.push({
        field: 'lines',
        issue: 'Put income and expense in an opening entry of their own, apart from the other balances',
      });
  }
  return { problems, lines: checked };
}

/**
 * An opening entry is balanced for the user: whatever the other lines leave over goes to Temporary
 * Opening. Any Temporary Opening line given is worked out again.
 */
export function balanceOpening(lines: JournalLineDto[], accounts: Account[]): JournalLineDto[] {
  const temporary = accounts.filter((a) => a.accountType === 'Temporary' && !a.isGroup && !a.disabled);
  if (!temporary.length) return lines;
  const names = new Set(accounts.filter((a) => a.accountType === 'Temporary').map((a) => a.name));
  const own = lines.filter((l) => !names.has(l.account));
  const { debit, credit } = totals(own);
  const left = (paise(debit) - paise(credit)) / 100;
  if (!left) return own;
  return [...own, { account: temporary[0]!.name, debit: left < 0 ? -left : 0, credit: left > 0 ? left : 0 }];
}

export function totals(lines: { debit?: unknown; credit?: unknown }[]) {
  const debit = lines.reduce((sum, l) => sum + paise(Number(l.debit ?? 0)), 0);
  const credit = lines.reduce((sum, l) => sum + paise(Number(l.credit ?? 0)), 0);
  return { debit: debit / 100, credit: credit / 100, balanced: debit === credit };
}
