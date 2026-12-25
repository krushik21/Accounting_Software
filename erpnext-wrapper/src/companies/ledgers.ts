import type { ErpNextClient } from '../erpnext/erpnext.client.js';

/**
 * The asset ledger customer-deducted TDS is posted to. ERPNext's standard India chart does not
 * have it, so it is created (once, safely repeated) under "Tax Assets".
 */
export async function ensureTdsReceivable(
  erp: Pick<ErpNextClient, 'getDoc' | 'insertDoc'>,
  company: string,
  abbr: string,
): Promise<string> {
  const name = `TDS Receivable - ${abbr}`;
  if (!(await erp.getDoc('Account', name))) {
    await erp.insertDoc('Account', {
      account_name: 'TDS Receivable',
      company,
      parent_account: `Tax Assets - ${abbr}`,
      account_type: 'Tax',
      is_group: 0,
    });
  }
  return name;
}

/** Expense ledgers for amounts that close a bill without money: kasar and cash discount. */
export async function ensureWriteOffLedgers(
  erp: Pick<ErpNextClient, 'getDoc' | 'insertDoc'>,
  company: string,
  abbr: string,
): Promise<void> {
  for (const account_name of ['Kasar', 'Cash Discount']) {
    if (await erp.getDoc('Account', `${account_name} - ${abbr}`)) continue;
    await erp.insertDoc('Account', {
      account_name,
      company,
      parent_account: `Indirect Expenses - ${abbr}`,
      is_group: 0,
    });
  }
}
