/**
 * Pure GST / TDS / MSME decisions for purchase and sales documents. No database, no I/O, so each
 * rule is easy to test and to explain to a chartered accountant. Keep legal references in comments.
 */

export type GstCategoryName =
  | 'REGISTERED_REGULAR'
  | 'REGISTERED_COMPOSITION'
  | 'UNREGISTERED'
  | 'SEZ'
  | 'OVERSEAS'
  | 'UIN_HOLDERS'
  | 'DEEMED_EXPORT'
  | 'TAX_DEDUCTOR';

/** CGST+SGST (same state), IGST (other state / SEZ), or no GST on the document. */
export type GstMode = 'CGST_SGST' | 'IGST' | 'NONE';

/** GST place-of-supply code for supplies outside India (exports). */
export const FOREIGN_PLACE_OF_SUPPLY = '96';

// ---------------------------------------------------------------------------
// Purchases
// ---------------------------------------------------------------------------

export interface PurchaseGstInput {
  supplierCategory: GstCategoryName;
  supplierStateCode: string;
  companyStateCode: string;
  /** Reverse charge for this bill (supplier default, or chosen on the bill). */
  reverseCharge: boolean;
}

export interface PurchaseGstDecision {
  mode: GstMode;
  /** GST is added to what we owe the supplier. False for reverse charge and for no-GST bills. */
  gstPayableToSupplier: boolean;
  reverseCharge: boolean;
  /** Goods are delivered to the company, so the place of supply is the company's state. */
  placeOfSupply: string;
  /** Plain-language note for the user / audit trail. */
  note: string | null;
}

/**
 * - Composition and unregistered suppliers cannot charge GST (CGST Act s.10(4), s.24): the bill is a
 *   bill of supply. GST appears only when the bill is under reverse charge (notified services such as
 *   GTA, s.9(3)); then the company pays it to the government, not to the supplier.
 * - Reverse charge: GST is computed but NOT payable to the supplier.
 * - SEZ suppliers: always IGST (IGST Act s.7(5)).
 * - Otherwise intra-state = CGST+SGST, inter-state = IGST.
 * - Overseas suppliers (import of goods/services) are not supported yet; the caller must reject them.
 */
export function decidePurchaseGst(i: PurchaseGstInput): PurchaseGstDecision {
  const placeOfSupply = i.companyStateCode;
  const sameState = i.supplierStateCode === i.companyStateCode;
  const cannotCharge = i.supplierCategory === 'UNREGISTERED' || i.supplierCategory === 'REGISTERED_COMPOSITION';

  if (i.reverseCharge) {
    return {
      mode: sameState ? 'CGST_SGST' : 'IGST',
      gstPayableToSupplier: false,
      reverseCharge: true,
      placeOfSupply,
      note: 'Reverse charge: GST is paid by the company, not to the supplier',
    };
  }
  if (cannotCharge) {
    return {
      mode: 'NONE',
      gstPayableToSupplier: false,
      reverseCharge: false,
      placeOfSupply,
      note:
        i.supplierCategory === 'REGISTERED_COMPOSITION'
          ? 'Composition supplier: bill of supply, no GST, no input tax credit'
          : 'Unregistered supplier: no GST on the bill, no input tax credit',
    };
  }
  const igst = i.supplierCategory === 'SEZ' || !sameState;
  return {
    mode: igst ? 'IGST' : 'CGST_SGST',
    gstPayableToSupplier: true,
    reverseCharge: false,
    placeOfSupply,
    note: null,
  };
}

/** Amount owed to the supplier: GST is excluded when the company pays it (reverse charge / no GST). */
export function payableToSupplier(subtotal: number, gstTotal: number, d: PurchaseGstDecision): number {
  return round2(d.gstPayableToSupplier ? subtotal + gstTotal : subtotal);
}

// ---------------------------------------------------------------------------
// Sales
// ---------------------------------------------------------------------------

export interface SalesGstInput {
  customerCategory: GstCategoryName;
  /** State where the goods are delivered (ship-to), else the billing state. */
  shipToStateCode: string;
  companyStateCode: string;
  /** Company has a Letter of Undertaking (LUT) number on file. */
  hasLut: boolean;
}

export interface SalesGstDecision {
  mode: GstMode;
  /** Export without payment of tax under LUT (zero-rated, IGST Act s.16). */
  zeroRated: boolean;
  placeOfSupply: string;
  note: string | null;
  /** Set when the invoice cannot be raised as asked. */
  problem: string | null;
}

/**
 * - Overseas customers: export of goods, zero-rated. Needs an LUT (else IGST must be paid and refund
 *   claimed, which this app does not do yet), so we ask for the LUT number in company settings.
 * - SEZ customers: IGST (inter-state, IGST Act s.7(5)); treated as taxable-with-payment-of-tax.
 * - Everyone else: place of supply is the delivery state; same state = CGST+SGST, else IGST.
 */
export function decideSalesGst(i: SalesGstInput): SalesGstDecision {
  if (i.customerCategory === 'OVERSEAS') {
    if (!i.hasLut) {
      return {
        mode: 'NONE',
        zeroRated: true,
        placeOfSupply: FOREIGN_PLACE_OF_SUPPLY,
        note: null,
        problem: 'Export invoices need the company LUT number (Settings → Export LUT No.)',
      };
    }
    return {
      mode: 'NONE',
      zeroRated: true,
      placeOfSupply: FOREIGN_PLACE_OF_SUPPLY,
      note: 'Export under LUT: zero-rated, no IGST charged',
      problem: null,
    };
  }
  const sameState = i.shipToStateCode === i.companyStateCode;
  const igst = i.customerCategory === 'SEZ' || !sameState;
  return {
    mode: igst ? 'IGST' : 'CGST_SGST',
    zeroRated: false,
    placeOfSupply: i.shipToStateCode,
    note: i.customerCategory === 'SEZ' ? 'SEZ customer: IGST charged' : null,
    problem: null,
  };
}

// ---------------------------------------------------------------------------
// TDS and MSME
// ---------------------------------------------------------------------------

/**
 * TDS defaults on a purchase bill. When the supplier has a TDS section the company deducts by default;
 * the user may switch it off on the bill. Without a PAN the law demands a higher rate (s.206AA, up to
 * 20%); we allow the bill but warn, and ERPNext's withholding category applies the rate.
 */
export function decideTds(input: {
  requested: boolean | undefined;
  supplierTdsCategoryId: string | null;
  supplierPan: string | null;
}): { apply: boolean; warnings: string[] } {
  const apply = input.requested ?? input.supplierTdsCategoryId !== null;
  const warnings: string[] = [];
  if (apply && !input.supplierPan) {
    warnings.push('Supplier has no PAN: TDS is deducted at the higher rate (s.206AA, up to 20%)');
  }
  if (!apply && input.supplierTdsCategoryId !== null) {
    warnings.push('TDS switched off although the supplier has a TDS section — confirm with your accountant');
  }
  return { apply, warnings };
}

/**
 * Section 43B(h) (from FY 2023-24): a payment to a Micro or Small enterprise must be made within the
 * agreed period, at most 45 days (15 days with no written agreement), or the expense is deductible only
 * when paid. Medium enterprises are not covered. Returns a warning, or null.
 */
export function msmePaymentWarning(msmeType: string, creditDays: number): string | null {
  if (msmeType !== 'MICRO' && msmeType !== 'SMALL') return null;
  if (creditDays > 45) {
    return `MSME supplier: credit of ${creditDays} days is above the 45-day limit of section 43B(h); the expense is deductible only when paid`;
  }
  return null;
}

/**
 * TDS a customer deducted from a receipt (Form 26AS / 26Q credit). Sanity limit: the highest rate in
 * the Act is 20% (s.206AA, no PAN), so more than 20% of the invoice's taxable value is a typing error.
 * Returns a message, or null when the amount is acceptable.
 */
export function customerTdsProblem(tdsAmount: number, invoiceSubtotal: number): string | null {
  if (tdsAmount <= 0) return null;
  const limit = round2(invoiceSubtotal * 0.2);
  if (tdsAmount > limit) {
    return `TDS ${tdsAmount} is above 20% of the invoice's taxable value (${limit}); check the amount`;
  }
  return null;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
