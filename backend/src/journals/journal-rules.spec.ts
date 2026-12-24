import { describe, expect, it } from 'vitest';
import type { Account } from '../accounts/accounts.service.js';
import { balanceOpening, checkLines, totals } from './journal-rules.js';

const account = (name: string, over: Partial<Account> = {}): Account => ({
  name,
  label: name,
  parent: 'x',
  isGroup: false,
  rootType: 'Asset',
  accountType: '',
  disabled: false,
  ...over,
});

const accounts = [
  account('Salary', { rootType: 'Expense' }),
  account('Cash', { accountType: 'Cash' }),
  account('Savings', { accountType: 'Bank' }),
  account('Debtors', { accountType: 'Receivable' }),
  account('Input Tax CGST', { accountType: 'Tax' }),
  account('TDS Payable', { accountType: 'Tax' }),
  account('Temporary Opening', { accountType: 'Temporary' }),
  account('Loans', { isGroup: true }),
  account('Old', { disabled: true }),
];

const issues = (kind: Parameters<typeof checkLines>[0], a: string, b: string) =>
  checkLines(kind, [{ account: a, debit: 5 }, { account: b, credit: 5 }], accounts).problems.map(
    (p) => p.issue,
  );

describe('journal rules', () => {
  it('takes a normal entry, TDS included', () => {
    expect(issues('JOURNAL', 'Salary', 'Cash')).toEqual([]);
    expect(issues('JOURNAL', 'TDS Payable', 'Savings')).toEqual([]);
    expect(issues('CONTRA', 'Cash', 'Savings')).toEqual([]);
  });

  it('lets a GST payment use GST accounts, money and interest, and nothing else', () => {
    expect(issues('GST_PAYMENT', 'Input Tax CGST', 'Savings')).toEqual([]);
    expect(issues('GST_PAYMENT', 'Input Tax CGST', 'Salary')).toEqual([]);
    expect(issues('GST_PAYMENT', 'Input Tax CGST', 'TDS Payable').join()).toContain('GST payment takes');
    expect(issues('GST_PAYMENT', 'Input Tax CGST', 'Debtors').join()).toContain('customer or supplier');
    expect(issues('GST_PAYMENT', 'Salary', 'Savings').join()).toContain('at least one GST account');
  });

  it.each([
    ['JOURNAL', 'Debtors', 'customer or supplier'],
    ['JOURNAL', 'Input Tax CGST', 'GST account'],
    ['JOURNAL', 'Temporary Opening', 'only for opening'],
    ['JOURNAL', 'Loans', 'is a group'],
    ['JOURNAL', 'Old', 'disabled'],
    ['JOURNAL', 'Nothing', 'not found'],
    ['CONTRA', 'Salary', 'cash and bank only'],
    ['OPENING', 'Salary', 'of their own'],
    ['OPENING', 'Savings', 'Opening Balances page'],
  ] as const)('%s refuses %s', (kind, name, words) => {
    expect(issues(kind, name, 'Cash').join(' ')).toContain(words);
  });

  it('takes a GST balance in an opening entry, both ways round', () => {
    expect(issues('OPENING', 'Input Tax CGST', 'Temporary Opening')).toEqual([]);
    expect(issues('OPENING', 'Temporary Opening', 'Input Tax CGST')).toEqual([]);
  });

  it('takes income and expense so far, when the opening entry holds nothing else', () => {
    expect(issues('OPENING', 'Salary', 'Temporary Opening')).toEqual([]);
  });

  it('refuses both sides or neither on a line', () => {
    const { problems } = checkLines('JOURNAL', [{ account: 'Cash', debit: 1, credit: 1 }, { account: 'Cash' }], accounts);
    expect(problems).toHaveLength(2);
  });

  it('adds money without rounding errors', () => {
    expect(totals([{ debit: 0.1, credit: 0 }, { debit: 0.2, credit: 0 }, { debit: 0, credit: 0.3 }]).balanced).toBe(true);
    expect(totals([{ debit: 100, credit: 0 }, { debit: 0, credit: 99.99 }]).balanced).toBe(false);
  });
});

describe('opening balances', () => {
  it('puts what is left over on Temporary Opening, replacing any line given for it', () => {
    const given = [{ account: 'Salary', credit: 0.3 }, { account: 'Cash', debit: 0.1 }, { account: 'Temporary Opening', debit: 99 }];
    expect(balanceOpening(given, accounts)).toEqual([
      given[0],
      given[1],
      { account: 'Temporary Opening', debit: 0.2, credit: 0 },
    ]);
    expect(balanceOpening(given.slice(0, 1), accounts)[1]).toMatchObject({ debit: 0.3, credit: 0 });
  });

  it('adds nothing when the lines already balance', () => {
    const given = [{ account: 'Cash', debit: 5 }, { account: 'Salary', credit: 5 }];
    expect(balanceOpening(given, accounts)).toEqual(given);
  });
});
