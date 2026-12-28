/**
 * Turns ERPNext's report shapes into the contract's own (docs/INTEGRATION/WRAPPER_CONTRACT.md), so
 * that the Main Backend never has to know how ERPNext lays a report out.
 */

export interface ReportColumn {
  fieldname: string;
  label: string;
  /** Currency, Float, Int, Percent, Check, Date, Data, Link ... */
  fieldtype: string;
  hidden?: boolean;
}

export interface ReportTable {
  columns: ReportColumn[];
  /** One object per row, keyed by fieldname; `indent` gives the depth of a tree row. */
  result: Record<string, unknown>[];
  /** The column that holds the books' id of a document, if the report lists documents. */
  documentColumn: string | null;
}

export interface Gstr1Document {
  /** The books' id of the invoice or note (the Main Backend's `erpName`). */
  ref: string;
  postingDate: string;
  customerName: string;
  customerGstin: string | null;
  /** The part of the return, as the GST portal names it. */
  section?: string;
  isReturn: boolean;
  isDebitNote: boolean;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface Gstr1HsnRow {
  hsnCode: string;
  description: string;
  uom: string;
  totalQty: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
}

type ErpTable = { columns: unknown[]; result: unknown[] };

const DOCUMENT_FIELDS = ['voucher_no', 'invoice', 'invoice_no'];

/** ERPNext sends a column as an object, or as "Label:Type/Options:width" text. */
function column(c: unknown, i: number): ReportColumn {
  const at = String(i);
  if (typeof c === 'string') {
    const [label = '', type = ''] = c.split(':');
    return { fieldname: at, label, fieldtype: type.split('/')[0]! };
  }
  if (!c || typeof c !== 'object') return { fieldname: at, label: '', fieldtype: '', hidden: true };
  const o = c as { fieldname?: string; label?: string; fieldtype?: string; hidden?: unknown };
  return {
    fieldname: o.fieldname ?? at,
    label: o.label ?? o.fieldname ?? '',
    fieldtype: o.fieldtype ?? '',
    ...(o.hidden ? { hidden: true } : {}),
  };
}

export function toReportTable(report: ErpTable): ReportTable {
  const columns = report.columns.map(column);
  const result = report.result.flatMap((row): Record<string, unknown>[] => {
    // ERPNext sends some rows (its Total line) as a list, one value for each column
    if (Array.isArray(row))
      return [Object.fromEntries(row.map((v, i) => [columns[i]?.fieldname ?? String(i), v]))];
    return row && typeof row === 'object' ? [row as Record<string, unknown>] : [];
  });
  const documentColumn =
    columns.find((c) => DOCUMENT_FIELDS.includes(c.fieldname))?.fieldname ?? null;
  return { columns, result, documentColumn };
}

interface RegisterLine {
  invoice_no: string;
  posting_date: string;
  customer_name: string;
  billing_address_gstin?: string;
  invoice_category?: string;
  is_return?: number;
  is_debit_note?: number;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
}
interface HsnReportLine {
  hsn_code: string;
  description: string;
  uom: string;
  quantity: number;
  total_taxable_value: number;
  total_cgst_amount: number;
  total_sgst_amount: number;
  total_igst_amount: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

// the Total line is a list; document and HSN lines are objects
const lines = <T>(t: ErpTable) =>
  t.result.filter((x): x is T => !!x && typeof x === 'object' && !Array.isArray(x));

interface AdvanceReportLine {
  posting_date: string;
  payment_entry: string;
  customer_name: string;
  paid_amount?: number;
  gst_paid?: number;
  gst_allocated?: number;
  against_voucher?: string;
}

export interface Gstr1Advance {
  ref: string;
  postingDate: string;
  customerName: string;
  /** Money received with GST inside it; 0 on a line that only takes GST back. */
  received: number;
  gstOnReceipt: number;
  /** The invoice that now charges the GST, on a line that takes it back. */
  againstRef: string | null;
  gstAdjusted: number;
}

/** GSTR-1 table 11: GST on advances, and what invoices have since taken over. */
export function gstr1Advances(report: ErpTable): Gstr1Advance[] {
  return lines<AdvanceReportLine>(report)
    .filter((l) => l.payment_entry)
    .map((l) => ({
      ref: l.payment_entry,
      postingDate: String(l.posting_date).slice(0, 10),
      customerName: l.customer_name,
      received: round2(Number(l.paid_amount ?? 0)),
      gstOnReceipt: round2(Number(l.gst_paid ?? 0)),
      againstRef: l.against_voucher || null,
      gstAdjusted: round2(Number(l.gst_allocated ?? 0)),
    }))
    .sort((a, b) => `${a.postingDate} ${a.ref}`.localeCompare(`${b.postingDate} ${b.ref}`));
}

/** One line per invoice or note, in date order, from India Compliance's GST sales register. */
export function gstr1Documents(register: ErpTable): Gstr1Document[] {
  const byName = new Map<string, RegisterLine[]>();
  for (const l of lines<RegisterLine>(register)) {
    if (!l.invoice_no) continue;
    byName.set(l.invoice_no, [...(byName.get(l.invoice_no) ?? []), l]);
  }
  const inDateOrder = [...byName].sort(([an, a], [bn, b]) =>
    `${a[0]!.posting_date} ${an}`.localeCompare(`${b[0]!.posting_date} ${bn}`),
  );
  return inDateOrder.map(([ref, rows]) => {
    const first = rows[0]!;
    // the books count a credit note as a minus; the return lists it as an amount
    const sign = first.is_return ? -1 : 1;
    const sum = (
      k: 'taxable_value' | 'cgst_amount' | 'sgst_amount' | 'igst_amount' | 'total_amount',
    ) => round2(sign * rows.reduce((t, r) => t + Number(r[k] ?? 0), 0));
    return {
      ref,
      postingDate: String(first.posting_date).slice(0, 10),
      customerName: first.customer_name,
      customerGstin: first.billing_address_gstin || null,
      section: first.invoice_category,
      isReturn: !!first.is_return,
      isDebitNote: !!first.is_debit_note,
      taxableValue: sum('taxable_value'),
      cgst: sum('cgst_amount'),
      sgst: sum('sgst_amount'),
      igst: sum('igst_amount'),
      total: sum('total_amount'),
    };
  });
}

/** The books give HSN lines apart for B2B, B2C and tax rate; the return has one per code and unit. */
export function gstr1Hsn(report: ErpTable): Gstr1HsnRow[] {
  const byHsn = new Map<string, Gstr1HsnRow>();
  for (const l of lines<HsnReportLine>(report)) {
    const key = `${l.hsn_code}:${l.uom}`;
    const cur = byHsn.get(key) ?? {
      hsnCode: l.hsn_code,
      description: l.description,
      uom: l.uom,
      totalQty: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
    };
    cur.totalQty = round3(cur.totalQty + Number(l.quantity));
    cur.taxableValue = round2(cur.taxableValue + Number(l.total_taxable_value));
    cur.cgst = round2(cur.cgst + Number(l.total_cgst_amount));
    cur.sgst = round2(cur.sgst + Number(l.total_sgst_amount));
    cur.igst = round2(cur.igst + Number(l.total_igst_amount));
    byHsn.set(key, cur);
  }
  return [...byHsn.values()];
}

/**
 * ERPNext's "Tax Withholding Details", one line per document that deducted and per section.
 * TDS cut on an advance is split by ERPNext when a bill uses it: the parts are put back together
 * here, under the payment that deducted it.
 */
export function tdsDeductions(report: ErpTable): TdsDeduction[] {
  const lines = new Map<string, TdsDeduction>();
  for (const row of report.result as Record<string, unknown>[]) {
    // the totals row is a list, not an object
    if (Array.isArray(row) || !row.withholding_name) continue;
    const ref = String(row.withholding_name);
    const section = String(row.tax_withholding_category ?? '');
    const onBill = row.withholding_doctype === 'Purchase Invoice';
    const line = lines.get(`${ref}|${section}`) ?? {
      ref,
      voucherType: String(row.withholding_doctype ?? ''),
      postingDate: String(row.transaction_date).slice(0, 10),
      partyName: String(row.party_name ?? row.party ?? ''),
      pan: row.tax_id ? String(row.tax_id) : null,
      section,
      supplierBillNo: onBill && row.supplier_invoice_no ? String(row.supplier_invoice_no) : null,
      taxableValue: 0,
      tdsAmount: 0,
    };
    line.taxableValue = paise(line.taxableValue + Number(row.total_amount ?? 0));
    line.tdsAmount = paise(line.tdsAmount + Number(row.tax_amount ?? 0));
    lines.set(`${ref}|${section}`, line);
  }
  return [...lines.values()]
    .filter((l) => l.tdsAmount !== 0)
    .sort((a, b) => a.postingDate.localeCompare(b.postingDate) || a.ref.localeCompare(b.ref));
}

/** TDS customers kept back: what was added to the "TDS Receivable" account, per voucher. */
export function tdsReceivable(
  entries: { voucher_no: string; posting_date: string; debit: number; credit: number }[],
): TdsReceivable[] {
  const vouchers = new Map<string, TdsReceivable>();
  for (const e of entries) {
    const v = vouchers.get(e.voucher_no) ?? {
      ref: e.voucher_no,
      postingDate: e.posting_date,
      tdsAmount: 0,
    };
    v.tdsAmount = paise(v.tdsAmount + Number(e.debit) - Number(e.credit));
    vouchers.set(e.voucher_no, v);
  }
  // a credit only clears the account (refund, set off against income tax): not a new deduction
  return [...vouchers.values()]
    .filter((v) => v.tdsAmount > 0)
    .sort((a, b) => a.postingDate.localeCompare(b.postingDate) || a.ref.localeCompare(b.ref));
}

/**
 * TDS that journal vouchers put into "TDS Payable", per voucher. A voucher that only pays it to the
 * government debits the account, so it drops out.
 */
export function tdsByJournal(
  entries: { voucher_no: string; posting_date: string; debit: number; credit: number }[],
): TdsReceivable[] {
  return tdsReceivable(entries.map((e) => ({ ...e, debit: e.credit, credit: e.debit })));
}

const paise = (n: number) => Math.round(n * 100) / 100;

export interface TdsDeduction {
  ref: string;
  voucherType: string;
  postingDate: string;
  partyName: string;
  pan: string | null;
  section: string;
  supplierBillNo: string | null;
  taxableValue: number;
  tdsAmount: number;
}

export interface TdsReceivable {
  ref: string;
  postingDate: string;
  tdsAmount: number;
}
