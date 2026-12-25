import { HttpStatus } from '@nestjs/common';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { findPosted, withAppRef } from './app-ref.js';
import type { ErpNextClient } from './erpnext.client.js';
import { extraOn, type SettleLine } from './settle.js';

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

type Allocation = SettleLine;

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
    if (rest > 0 || extraOn(a) > 0) money.push({ ...a, allocatedAmount: rest });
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
    for (const name of a.noteErpNames ?? []) {
      if (notes.some((n) => n.name === name)) continue;
      const note = await erp.getDoc<Voucher>(doctype, name);
      if (note) notes.push(note);
    }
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
 * A rate-difference note is not a return of goods, so it is not made "against" its bill (ERPNext
 * would count its quantity as returned). Its credit starts on the note itself; this sets it against
 * what the bill still owes. Safe to repeat: it works from what both still show.
 */
export async function applyRateNote(
  erp: Pick<ErpNextClient, 'getDoc' | 'insertDoc' | 'updateDoc'>,
  doctype: 'Sales Invoice' | 'Purchase Invoice',
  o: Omit<Parameters<typeof applyCredit>[1], 'allocations' | 'submit'> & {
    noteErpName: string;
    billErpName: string;
  },
): Promise<void> {
  type Voucher = { docstatus?: number; outstanding_amount?: number };
  const paise = (n: number | undefined) => Math.round(Number(n ?? 0) * 100);
  const note = await erp.getDoc<Voucher>(doctype, o.noteErpName);
  if (note?.docstatus !== 1) return;
  const bill = await erp.getDoc<Voucher>(doctype, o.billErpName);
  const take = Math.min(-paise(note.outstanding_amount), paise(bill?.outstanding_amount)) / 100;
  if (take <= 0) return;
  await applyCredit(erp, {
    ...o,
    allocations: [
      { invoiceErpName: o.billErpName, allocatedAmount: take },
      { invoiceErpName: o.noteErpName, allocatedAmount: -take },
    ],
    submit: true,
  });
}

/** Before a rate-difference note is cancelled: takes it off the bill it was set against. */
export async function undoRateNote(
  erp: Pick<ErpNextClient, 'listDocs' | 'updateDoc'>,
  company: string,
  noteErpName: string,
): Promise<void> {
  const rows = await erp.listDocs<{ name: string }>('Journal Entry', {
    filters: [
      ['Journal Entry Account', 'reference_name', '=', noteErpName],
      ['company', '=', company],
      ['docstatus', '=', 1],
    ],
  });
  for (const name of new Set(rows.map((r) => r.name)))
    await erp.updateDoc('Journal Entry', name, { docstatus: 2 });
}
