import { describe, expect, it } from 'vitest';
import { accountRows, type Account } from '@/features/accounts/accounts-api';

const account = (name: string, parent: string): Account => ({
  name,
  label: name,
  parent,
  isGroup: true,
  rootType: 'Liability',
  accountType: '',
  disabled: false,
});

describe('accountRows', () => {
  it('works out how deep each account sits and the groups above it', () => {
    const rows = accountRows([account('Liabilities', ''), account('Loans', 'Liabilities'), account('HDFC', 'Loans')]);
    expect(rows.map((r) => [r.depth, r.path])).toEqual([
      [0, ''],
      [1, 'Liabilities'],
      [2, 'Liabilities / Loans'],
    ]);
  });
});
