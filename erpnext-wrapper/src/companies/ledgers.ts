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
