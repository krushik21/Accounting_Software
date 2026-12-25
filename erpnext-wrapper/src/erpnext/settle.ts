import { ensureTdsReceivable, ensureWriteOffLedgers } from '../companies/ledgers.js';
import { findPosted, withAppRef } from './app-ref.js';
import type { ErpNextClient } from './erpnext.client.js';

export type SettleLine = {
  invoiceErpName: string;
  allocatedAmount: number;
  tdsAmount?: number;
  kasarAmount?: number;
  discountAmount?: number;
  /** On a line that uses credit: rate-difference notes of that bill, which hold their own credit. */
  noteErpNames?: string[];
};

const paise = (n: number | undefined) => Math.round((n ?? 0) * 100);

/** TDS, kasar and discount on one line: they settle the bill but no money moves for them. */
export function extraOn(a: SettleLine): number {
  return (paise(a.tdsAmount) + paise(a.kasarAmount) + paise(a.discountAmount)) / 100;
}

/** The ledger each of those goes to, with its total over all lines. Ledgers are made if missing. */
export async function extraLedgers(
  erp: Pick<ErpNextClient, 'getDoc' | 'insertDoc'>,
  company: string,
  abbr: string,
  lines: SettleLine[],
): Promise<{ account: string; amount: number }[]> {
  const total = (k: 'tdsAmount' | 'kasarAmount' | 'discountAmount') =>
    lines.reduce((sum, a) => sum + paise(a[k]), 0) / 100;
  const rows = [
    { account: `TDS Receivable - ${abbr}`, amount: total('tdsAmount') },
    { account: `Kasar - ${abbr}`, amount: total('kasarAmount') },
    { account: `Cash Discount - ${abbr}`, amount: total('discountAmount') },
  ].filter((r) => r.amount > 0);
  if (rows.some((r) => r.account.startsWith('TDS'))) await ensureTdsReceivable(erp, company, abbr);
  if (rows.some((r) => !r.account.startsWith('TDS'))) await ensureWriteOffLedgers(erp, company, abbr);
  return rows;
}

/**
 * A receipt or payment with no money at all: what closes the bill is TDS kept, kasar or discount
 * (the rest was settled by an advance or earlier). ERPNext takes no payment of zero, so it is a
 * journal entry against the invoice.
 */
export async function syncNoMoney(
  erp: ErpNextClient,
  o: {
    company: string;
    abbr: string;
    costCenter?: string | null;
    account: string;
    party: { type: 'Customer' | 'Supplier'; name: string };
    postingDate: string;
    allocations: SettleLine[];
    code: string;
    status: string;
    erpName?: string | null;
    appRef?: string;
  },
): Promise<{ erpName: string }> {
  const known = o.erpName || (await findPosted(erp, 'Journal Entry', o.company, o.appRef));
  if (known) {
    const cur = await erp.getDoc<{ name: string; docstatus?: number }>('Journal Entry', known);
    if (cur) {
      if (o.status === 'CANCELLED' && cur.docstatus === 1)
        await erp.updateDoc('Journal Entry', cur.name, { docstatus: 2 });
      else if (o.status === 'CANCELLED' && (cur.docstatus ?? 0) === 0)
        await erp.deleteDoc('Journal Entry', cur.name);
      return { erpName: cur.name };
    }
  }
  if (o.status === 'CANCELLED') return { erpName: '' };
  const customer = o.party.type === 'Customer';
  const ledgers = await extraLedgers(erp, o.company, o.abbr, o.allocations);
  // a customer's bill is closed by a credit, a supplier's by a debit
  const [ledgerSide, partySide] = customer
    ? (['debit_in_account_currency', 'credit_in_account_currency'] as const)
    : (['credit_in_account_currency', 'debit_in_account_currency'] as const);
  const doc = await erp.insertDoc<{ name: string }>('Journal Entry', {
    voucher_type: 'Journal Entry',
    company: o.company,
    posting_date: o.postingDate,
    user_remark: withAppRef(`${o.code}: settled without money`, o.appRef),
    accounts: [
      ...ledgers.map((l) => ({
        account: l.account,
        [ledgerSide]: l.amount,
        ...(o.costCenter ? { cost_center: o.costCenter } : {}),
      })),
      ...o.allocations
        .filter((a) => extraOn(a) > 0)
        .map((a) => ({
          account: o.account,
          party_type: o.party.type,
          party: o.party.name,
          reference_type: customer ? 'Sales Invoice' : 'Purchase Invoice',
          reference_name: a.invoiceErpName,
          [partySide]: extraOn(a),
        })),
    ],
  });
  if (o.status === 'SUBMITTED') await erp.updateDoc('Journal Entry', doc.name, { docstatus: 1 });
  return { erpName: doc.name };
}
