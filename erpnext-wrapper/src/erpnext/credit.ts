import { HttpStatus } from '@nestjs/common';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { findPosted, withAppRef } from './app-ref.js';
import type { ErpNextClient } from './erpnext.client.js';

/**
 * Sets the credit held on some bills against what is owed on others, for one customer or supplier.
 * No money moves. ERPNext does the same from its own reconciliation screen: a journal entry of type
 * "Credit Note" (customer) or "Debit Note" (supplier), one line against each document.
 */
export async function applyCredit(
  erp: Pick<ErpNextClient, 'insertDoc' | 'updateDoc'>,
  o: {
    company: string;
    postingDate: string;
    party: { type: 'Customer' | 'Supplier'; name: string };
    account: string;
    /** Plus: what is being settled. Minus: the credit being used. */
    allocations: { invoiceErpName: string; allocatedAmount: number }[];
    remarks: string | undefined;
    submit: boolean;
  },
): Promise<{ erpName: string }> {
  const customer = o.party.type === 'Customer';
  const doc = await erp.insertDoc<{ name: string }>('Journal Entry', {
    voucher_type: customer ? 'Credit Note' : 'Debit Note',
    company: o.company,
    posting_date: o.postingDate,
    user_remark: o.remarks,
    accounts: o.allocations.map((a) => {
      const amount = Math.abs(a.allocatedAmount);
      // settling lowers what is owed: a credit for a customer, a debit for a supplier
      const credit = a.allocatedAmount > 0 === customer;
      return {
        account: o.account,
        party_type: o.party.type,
        party: o.party.name,
        reference_type: customer ? 'Sales Invoice' : 'Purchase Invoice',
        reference_name: a.invoiceErpName,
        ...(credit ? { credit_in_account_currency: amount } : { debit_in_account_currency: amount }),
      };
    }),
  });
  if (o.submit) await erp.updateDoc('Journal Entry', doc.name, { docstatus: 1 });
  return { erpName: doc.name };
}

type Allocation = { invoiceErpName: string; allocatedAmount: number; tdsAmount?: number };

/**
 * Divides a receipt or payment that uses credit: `credit` is what the credit settles (with the
 * minus lines it comes from), `money` is what is left for the money (and TDS) to settle.
 */
export function splitCredit<T extends Allocation>(allocations: T[]) {
  const paise = (n: number) => Math.round(n * 100);
  const used = allocations.filter((a) => a.allocatedAmount < 0);
  let left = used.reduce((sum, a) => sum - paise(a.allocatedAmount), 0);
  const credit: Allocation[] = [];
  const money: T[] = [];
  for (const a of allocations) {
    if (a.allocatedAmount < 0) continue;
    const take = Math.min(left, paise(a.allocatedAmount));
    left -= take;
    if (take > 0) credit.push({ invoiceErpName: a.invoiceErpName, allocatedAmount: take / 100 });
    const rest = (paise(a.allocatedAmount) - take) / 100;
    if (rest > 0 || (a.tdsAmount ?? 0) > 0) money.push({ ...a, allocatedAmount: rest });
  }
  return { credit: [...credit, ...used], money };
}

/**
 * The app says which bill the credit is on; this says where ERPNext holds it. ERPNext leaves a
 * note on itself (not on its bill) when the note is larger than what the bill still owed, and then
 * also leaves that rest of the bill open: it is settled from the note here, as the app already shows.
 */
export async function locateCredit(
  erp: Pick<ErpNextClient, 'getDoc' | 'listDocs'>,
  doctype: 'Sales Invoice' | 'Purchase Invoice',
  allocations: Allocation[],
): Promise<Allocation[]> {
  type Voucher = { name: string; outstanding_amount?: number };
  const paise = (n: number | undefined) => Math.round(Number(n ?? 0) * 100);
  const out: Allocation[] = [];
  for (const a of allocations) {
    if (a.allocatedAmount > 0) {
      out.push(a);
      continue;
    }
    const bill = await erp.getDoc<Voucher>(doctype, a.invoiceErpName);
    const notes = await erp.listDocs<Voucher>(doctype, {
      filters: [
        ['return_against', '=', a.invoiceErpName],
        ['docstatus', '=', 1],
      ],
      fields: ['name', 'outstanding_amount'],
    });
    const due = Math.max(0, paise(bill?.outstanding_amount));
    let need = due - paise(a.allocatedAmount);
    if (due) out.push({ invoiceErpName: a.invoiceErpName, allocatedAmount: due / 100 });
    for (const v of [...(bill ? [bill] : []), ...notes]) {
      const take = Math.min(need, -paise(v.outstanding_amount));
      if (take <= 0) continue;
      out.push({ invoiceErpName: v.name, allocatedAmount: -take / 100 });
      need -= take;
    }
    if (need > 0)
      throw new WrapperError(
        ErrorCode.ENGINE_VALIDATION_ERROR,
        `Accounting does not show that much credit on ${a.invoiceErpName}`,
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
  }
  return out;
}

/** Posts the journal entry for credit used, or cancels it with its receipt / payment. */
export async function syncCredit(
  erp: ErpNextClient,
  o: Omit<Parameters<typeof applyCredit>[1], 'remarks' | 'submit'> & {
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
  // cancelled before it was ever posted: there is nothing to undo
  if (o.status === 'CANCELLED') return { erpName: '' };
  return applyCredit(erp, {
    ...o,
    allocations: await locateCredit(
      erp,
      o.party.type === 'Customer' ? 'Sales Invoice' : 'Purchase Invoice',
      o.allocations,
    ),
    remarks: withAppRef(`${o.code}: credit used`, o.appRef),
    submit: o.status === 'SUBMITTED',
  });
}

/**
 * A receipt that brought no money because an advance settled the invoice, while the customer kept
 * TDS: ERPNext takes no payment of zero, so the TDS is a journal entry against the invoice.
 */
export async function syncTdsOnly(
  erp: ErpNextClient,
  o: {
    company: string;
    abbr: string;
    account: string;
    customer: string;
    postingDate: string;
    allocations: Allocation[];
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
  const kept = o.allocations.filter((a) => (a.tdsAmount ?? 0) > 0);
  const total = kept.reduce((sum, a) => sum + Math.round(a.tdsAmount! * 100), 0) / 100;
  const doc = await erp.insertDoc<{ name: string }>('Journal Entry', {
    voucher_type: 'Journal Entry',
    company: o.company,
    posting_date: o.postingDate,
    user_remark: withAppRef(`${o.code}: TDS kept by the customer`, o.appRef),
    accounts: [
      { account: `TDS Receivable - ${o.abbr}`, debit_in_account_currency: total },
      ...kept.map((a) => ({
        account: o.account,
        party_type: 'Customer',
        party: o.customer,
        reference_type: 'Sales Invoice',
        reference_name: a.invoiceErpName,
        credit_in_account_currency: a.tdsAmount,
      })),
    ],
  });
  if (o.status === 'SUBMITTED') await erp.updateDoc('Journal Entry', doc.name, { docstatus: 1 });
  return { erpName: doc.name };
}
