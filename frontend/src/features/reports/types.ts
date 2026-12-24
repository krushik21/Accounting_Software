export interface PartyRef {
  id: string;
  code: string;
  name: string;
  gstin?: string | null;
}

export interface RegisterRow {
  id: string;
  code: string;
  billNo?: string;
  postingDate: string;
  supplier?: PartyRef;
  customer?: PartyRef;
  subtotal: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  tdsAmount?: number;
  totalAmount: number;
  outstandingAmount?: number;
}

export interface Register {
  /** Rows across all pages (the tables hold one page each). */
  invoicesTotal?: number;
  notesTotal?: number;
  summary: Record<string, number>;
  invoices: RegisterRow[];
  debitNotes?: RegisterRow[];
  creditNotes?: RegisterRow[];
}

export interface DueRow {
  invoiceId: string;
  code: string;
  billNo?: string;
  postingDate: string;
  supplier?: PartyRef;
  customer?: PartyRef;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
}

export interface CreditRow {
  party: { id: string; code: string; name: string } | null;
  creditAmount: number;
  invoices: number;
}

export interface Outstanding {
  /** Rows across all pages (the tables hold one page each). */
  receivablesCount?: number;
  payablesCount?: number;
  totalReceivable: number;
  totalPayable: number;
  /** Money a party has in credit with us (refund due) or we have with a supplier. */
  customerCredits?: CreditRow[];
  supplierCredits?: CreditRow[];
  totalCustomerCredit?: number;
  totalSupplierCredit?: number;
  receivables: DueRow[];
  payables: DueRow[];
}

export interface AgeRow {
  party: PartyRef;
  current: number;
  days31to60: number;
  days61to90: number;
  over90: number;
  total: number;
}

export interface AgeSide {
  rows: AgeRow[];
  totals: Omit<AgeRow, 'party'>;
}

export interface Ageing {
  asOn: string;
  receivables: AgeSide;
  payables: AgeSide;
}

export interface TdsDeducted {
  id: string;
  code: string;
  billNo: string;
  postingDate: string;
  supplier: PartyRef;
  pan: string | null;
  section: string;
  taxableValue: number;
  tdsAmount: number;
  depositDueDate: string;
}

export interface TdsByCustomer {
  paymentCode: string;
  postingDate: string;
  customer: PartyRef;
  invoiceCode: string;
  tdsAmount: number;
}

export interface TdsReport {
  summary: { tdsToDeposit: number; tdsClaimable: number };
  bySection: { section: string; bills: number; taxableValue: number; tdsAmount: number }[];
  deducted: TdsDeducted[];
  byCustomers: TdsByCustomer[];
}

export interface GstRow {
  code: string;
  postingDate: string;
  customerName: string;
  gstin?: string | null;
  againstInvoice?: string;
  /** B2C rows: which part of the return, e.g. B2C (Others). */
  section?: string;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  invoiceValue?: number;
  noteValue?: number;
}

export interface HsnRow {
  hsnCode: string;
  description: string;
  uom: string;
  totalQty: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
}

export interface AdvanceGstRow {
  code: string;
  postingDate: string;
  customerName: string;
  received: number;
  gstOnReceipt: number;
  againstInvoice: string;
  gstAdjusted: number;
}

export interface Gstr1 {
  b2b: GstRow[];
  b2c: GstRow[];
  cdnr: GstRow[];
  advances?: AdvanceGstRow[];
  hsnSummary: HsnRow[];
}

export interface Tax3 {
  cgst: number;
  sgst: number;
  igst: number;
}

export interface Gstr3b {
  outwardSupplies: Tax3 & { taxableValue: number };
  eligibleItc: Tax3;
  blockedItc?: Tax3;
  inwardReverseCharge: { taxableValue: number } & Partial<Tax3>;
  netTaxPayable: Tax3 & { total: number };
  reverseChargePayableInCash?: number;
}

export interface HsnSummary {
  outward: HsnRow[];
  inward: HsnRow[];
}

/** What the accounting engine (ERPNext) returns for its reports. */
export interface ErpReport {
  columns: unknown[];
  result: unknown[];
}
