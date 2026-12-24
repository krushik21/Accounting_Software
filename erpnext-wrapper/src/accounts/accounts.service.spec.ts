import { describe, expect, it, vi } from 'vitest';
import type { ErpNextClient } from '../erpnext/erpnext.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AccountsService } from './accounts.service.js';

const prisma = {
  tenant: { findUnique: async () => ({ status: 'ACTIVE', erpCompany: 'Mine' }) },
} as unknown as PrismaService;

const account = (over: Record<string, unknown> = {}) => ({
  name: 'Loan - M',
  account_name: 'Loan',
  company: 'Mine',
  parent_account: 'Loans - M',
  is_group: 0,
  root_type: 'Liability',
  account_type: '',
  disabled: 0,
  ...over,
});

function service(doc: Record<string, unknown>, over: Record<string, unknown> = {}) {
  const erp = {
    getDoc: vi.fn(async (doctype: string) => (doctype === 'Company' ? { default_x: 'Used - M' } : doc)),
    listDocs: vi.fn(async () => []),
    insertDoc: vi.fn(async (_d: string, body: Record<string, unknown>) => ({ ...account(), ...body })),
    updateDoc: vi.fn(async () => ({})),
    runDocMethod: vi.fn(async () => undefined),
    ...over,
  };
  return { erp, accounts: new AccountsService(prisma, erp as unknown as ErpNextClient) };
}

describe('AccountsService', () => {
  it("never touches another company's account", async () => {
    const { accounts, erp } = service(account({ company: 'Theirs' }));
    await expect(accounts.makeGroup('t', { account: 'Loan - M' })).rejects.toThrow('not found');
    expect(erp.runDocMethod).not.toHaveBeenCalled();
  });

  it('adds only under a group, and marks a new cash box as cash', async () => {
    await expect(service(account()).accounts.create('t', { name: 'A', parent: 'Loan - M' })).rejects.toThrow(
      'not a group',
    );
    const cash = service(account({ is_group: 1, account_type: 'Cash' }));
    await cash.accounts.create('t', { name: 'Shop cash', parent: 'Loan - M' });
    expect(cash.erp.insertDoc.mock.calls[0]![1]).toMatchObject({ company: 'Mine', account_type: 'Cash' });
  });

  it('keeps bank accounts out, and refuses a used name', async () => {
    const bank = service(account({ is_group: 1, account_type: 'Bank' }));
    await expect(bank.accounts.create('t', { name: 'A', parent: 'x' })).rejects.toThrow('Company Settings');
    const used = service(account({ is_group: 1 }), { listDocs: vi.fn(async () => [{ name: 'A - M' }]) });
    await expect(used.accounts.create('t', { name: 'A', parent: 'x' })).rejects.toThrow('already exists');
  });

  it('does not change accounts the software uses, or with entries or a balance', async () => {
    const typed = service(account({ account_type: 'Tax' }));
    await expect(typed.accounts.makeGroup('t', { account: 'x' })).rejects.toThrow('used by the software');
    const def = service(account({ name: 'Used - M' }));
    await expect(def.accounts.setDisabled('t', { account: 'x', disabled: true })).rejects.toThrow('used by');
    const posted = service(account(), { listDocs: vi.fn(async () => [{ name: 'gl' }]) });
    await expect(posted.accounts.makeGroup('t', { account: 'x' })).rejects.toThrow('has entries');
    const owing = service(account(), { listDocs: vi.fn(async () => [{ debit: 0, credit: 500 }]) });
    await expect(owing.accounts.setDisabled('t', { account: 'x', disabled: true })).rejects.toThrow('balance');
    expect(owing.erp.updateDoc).not.toHaveBeenCalled();
  });
});
