export type Side = 'purchase' | 'sales';
export type DocKey = 'order' | 'movement' | 'return' | 'invoice' | 'note' | 'payment';

export interface Ref {
  id: string;
  code?: string;
  name?: string;
}

export interface DocLine {
  id: string;
  itemId: string;
  uomId: string;
  qty: number | string;
  rate?: number | string;
  lotNumber?: string | null;
  receivedQty?: number | string;
  deliveredQty?: number | string;
  billedQty?: number | string;
  returnedQty?: number | string;
  /** On an order line: goods a bill / invoice made straight from the order already moved in stock. */
  directBilledQty?: number | string;
  debitedQty?: number | string;
  creditedQty?: number | string;
  /** On a bill / invoice line: the receipt / delivery line it came from. */
  prItemId?: string | null;
  dlnItemId?: string | null;
  /** On a debit / credit note line: how much of the quantity is goods that went back / came back. */
  goodsBackQty?: number | string;
  item: { id: string; itemCode: string; itemName: string; trackLots?: boolean; itemType?: string };
  uom: { id: string; name: string };
}

export interface DocAllocation {
  id: string;
  allocatedAmount: number | string;
  tdsAmount?: number | string;
  kasarAmount?: number | string;
  discountAmount?: number | string;
  purchaseInvoice?: { id: string; code: string; billNo?: string };
  salesInvoice?: { id: string; code: string };
}

/** One shape for every purchase / sales document; each screen reads only what it needs. */
export interface TradeDoc {
  rateOnly?: boolean;
  id: string;
  code: string;
  status: string;
  createdAt?: string;
  /** On a bill / invoice with goods but no receipt / delivery: the warehouse its goods went through. */
  warehouseId?: string | null;
  syncStatus?: string;
  syncError?: string | null;
  cancelReason?: string | null;
  totalAmount?: number;
  subtotal?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  placeOfSupply?: string | null;
  isExport?: boolean;
  isReverseCharge?: boolean;
  amount?: number | string;
  paidAmount?: number;
  outstandingAmount?: number;
  /** Credit the party holds on this bill (a note or payment beyond what was owed). */
  creditAmount?: number;
  /** Receipt / payment: the part not set against any bill, and how much of it is used up. */
  advanceAmount?: number;
  advanceUsed?: number;
  advanceGstRate?: number | null;
  tdsCategoryId?: string | null;
  billAdvances?: { amount: number | string; advance: { code: string } }[];
  isOpening?: boolean;
  advanceUses?: {
    id: string;
    amount: number;
    advance: { id: string; code: string };
    salesInvoice?: { id: string; code: string };
    purchaseInvoice?: { id: string; code: string };
  }[];
  tdsAmount?: number;
  billNo?: string;
  reason?: string | null;
  notes?: string | null;
  modeOfPayment?: string;
  /** Draft debit / credit note: the part more than what its invoice still owes (kept as credit). */
  excessOverOwed?: number;
  bankAccountId?: string | null;
  referenceNo?: string | null;
  referenceDate?: string | null;
  paymentTerms?:
    (Ref & { discountPercent?: string | number | null; discountDays?: number | null }) | null;
  supplier?: Ref;
  customer?: Ref;
  warehouse?: Ref;
  purchaseReceipt?: Ref;
  purchaseInvoice?: Ref;
  deliveryNote?: Ref;
  salesInvoice?: Ref;
  purchaseOrderId?: string | null;
  salesOrderId?: string | null;
  orderDate?: string;
  receiptDate?: string;
  deliveryDate?: string;
  returnDate?: string;
  postingDate?: string;
  items?: DocLine[];
  allocations?: DocAllocation[];
}

/** One page of a document list, as the server sends it. */
export interface DocPage {
  docs: TradeDoc[];
  total: number;
  page: number;
  pageSize: number;
}
