import { describe, expect, it, vi } from 'vitest';
import type { ErpNextClient } from '../erpnext/erpnext.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { JournalDto } from './journals.dto.js';
import { JournalsService } from './journals.service.js';

const prisma = {
  tenant: { findUnique: async () => ({ status: 'ACTIVE', erpCompany: 'Mine' }) },
} as unknown as PrismaService;

const entry: JournalDto = {
  code: 'JV-0001',
  postingDate: '2026-12-24',
  kind: 'JOURNAL',
  narration: 'Salary',
  status: 'SUBMITTED',
  lines: [
    { account: 'Salary - M', debit: 100, credit: 0 },
    { account: 'Cash - M', debit: 0, credit: 100 },
  ],
};

function service(found: { name: string; docstatus: number }[] = []) {
  const erp = {
    listDocs: vi.fn(async (doctype: string) => {
      if (doctype === 'Journal Entry') return found;
      if (doctype === 'Account')
        return [
          { name: 'Salary - M', root_type: 'Expense' },
          { name: 'Cash - M', root_type: 'Asset' },
        ];
      return [{ name: '2026-2027' }];
    }),
    getDoc: vi.fn(async (doctype: string) =>
      doctype === 'Company' ? { cost_center: 'Main - M' } : { name: 'JE-1', company: 'Mine', docstatus: 1 },
    ),
    insertDoc: vi.fn(async (_d: string, _body: Record<string, unknown>) => ({ name: 'JE-2' })),
    updateDoc: vi.fn(async () => ({})),
    deleteDoc: vi.fn(async () => undefined),
  };
  return { erp, journals: new JournalsService(prisma, erp as unknown as ErpNextClient) };
}

describe('JournalsService', () => {
  it('posts with our id in the remarks and a cost centre on the expense line only', async () => {
    const { journals, erp } = service();
    await expect(journals.sync('t', entry, 'ref-1')).resolves.toEqual({ erpName: 'JE-2' });
    const body = erp.insertDoc.mock.calls[0]![1] as { user_remark: string; accounts: object[] };
    expect(body.user_remark).toBe('JV-0001: Salary [app ref-1]');
    expect(body.accounts[0]).toMatchObject({ cost_center: 'Main - M' });
    expect(body.accounts[1]).not.toHaveProperty('cost_center');
  });

  it('posts an opening entry with income or expense as an ordinary one', async () => {
    const opening = { ...entry, kind: 'OPENING' as const };
    const profit = service();
    await profit.journals.sync('t', opening, 'ref-1');
    expect(profit.erp.insertDoc.mock.calls[0]![1]).toMatchObject({ voucher_type: 'Journal Entry', is_opening: 'No' });

    const balances = service();
    await balances.journals.sync(
      't',
      { ...opening, lines: [{ account: 'Cash - M', debit: 100, credit: 0 }, { account: 'Cash - M', debit: 0, credit: 100 }] },
      'ref-2',
    );
    expect(balances.erp.insertDoc.mock.calls[0]![1]).toMatchObject({ voucher_type: 'Opening Entry', is_opening: 'Yes' });
  });

  it('makes no second entry when sent again', async () => {
    const { journals, erp } = service([{ name: 'JE-1', docstatus: 1 }]);
    await expect(journals.sync('t', entry, 'ref-1')).resolves.toEqual({ erpName: 'JE-1' });
    expect(erp.insertDoc).not.toHaveBeenCalled();
    expect(erp.updateDoc).not.toHaveBeenCalled();
  });

  it('cancels the posted one, and does nothing for one that never arrived', async () => {
    const cancelled = { ...entry, status: 'CANCELLED' as const };
    const posted = service([{ name: 'JE-1', docstatus: 1 }]);
    await posted.journals.sync('t', cancelled, 'ref-1');
    expect(posted.erp.updateDoc).toHaveBeenCalledWith('Journal Entry', 'JE-1', { docstatus: 2 });
    const never = service();
    await expect(never.journals.sync('t', cancelled, 'ref-1')).resolves.toEqual({ erpName: null });
    expect(never.erp.insertDoc).not.toHaveBeenCalled();
  });
});
