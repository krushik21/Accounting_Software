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

// ---------------------------------------------------------------------------
// Party-level tax settings: lower-deduction certificate (s.197), TCS, customer-deducted TDS
// ---------------------------------------------------------------------------

export interface PartyProblem {
  field: string;
  issue: string;
}

/** TDS sections a customer may deduct from our receipts (free text is not accepted: a typo would hide the section). */
export const CUSTOMER_TDS_SECTIONS = ['194C', '194Q', '194J', '194H', '194I', '194A', 'OTHER'] as const;
export type CustomerTdsSection = (typeof CUSTOMER_TDS_SECTIONS)[number];

/** TCS sections that can still apply to a textile seller (s.206C(1H) is gone from 1 Apr 2025). */
export const TCS_SECTIONS = ['206C(1)', '206C(1F)', 'OTHER'] as const;
export type TcsSection = (typeof TCS_SECTIONS)[number];

export interface LowerDeductionCert {
  certNo: string | null;
  /** Percentage on the certificate (0–100), lower than the normal section rate. */
  rate: number | null;
  /** ISO dates (yyyy-mm-dd). */
  validFrom: string | null;
  validTo: string | null;
}

/**
 * Lower / nil deduction certificate under s.197 (TDS) — the supplier's assessing officer fixes a lower
 * rate for a financial year. All four parts go together; the rate must be 0–100 and the period must run
 * forward. The certificate only makes sense when the supplier has a TDS section.
 */
export function checkLowerDeductionCert(c: LowerDeductionCert, hasTdsSection: boolean): PartyProblem[] {
  const parts = [c.certNo, c.rate, c.validFrom, c.validTo];
  const given = parts.filter((x) => x !== null && x !== undefined && x !== '').length;
  if (given === 0) return [];
  const out: PartyProblem[] = [];
  if (given < 4)
    out.push({
      field: 'tdsLowerCertNo',
      issue: 'lower-deduction certificate needs certificate number, rate, valid-from and valid-to together',
    });
  if (!hasTdsSection)
    out.push({ field: 'tdsLowerCertNo', issue: 'a lower-deduction certificate needs a TDS section on the supplier' });
  if (c.rate !== null && (c.rate < 0 || c.rate > 100))
    out.push({ field: 'tdsLowerRate', issue: 'tdsLowerRate must be between 0 and 100' });
  if (c.validFrom && c.validTo && c.validTo < c.validFrom)
    out.push({ field: 'tdsLowerValidTo', issue: 'tdsLowerValidTo cannot be before tdsLowerValidFrom' });
  return out;
}

export type CertState = 'NONE' | 'VALID' | 'EXPIRED' | 'NOT_STARTED';

/** Is the certificate in force on this date (the bill's posting date)? */
export function lowerDeductionState(c: LowerDeductionCert, onDate: string): CertState {
  if (!c.certNo || c.rate === null || !c.validFrom || !c.validTo) return 'NONE';
  if (onDate < c.validFrom) return 'NOT_STARTED';
  if (onDate > c.validTo) return 'EXPIRED';
  return 'VALID';
}

/** Notes shown on a purchase bill that deducts TDS from a supplier holding a certificate. Never blocks. */
export function lowerDeductionWarnings(c: LowerDeductionCert, onDate: string): string[] {
  const st = lowerDeductionState(c, onDate);
  if (st === 'VALID')
    return [
      `Supplier holds lower-deduction certificate ${c.certNo} (${c.rate}% until ${c.validTo}): deduct at that rate, within the amount limit on the certificate. Check the TDS amount before paying`,
    ];
  if (st === 'EXPIRED')
    return [`Lower-deduction certificate ${c.certNo} expired on ${c.validTo}: TDS is deducted at the normal rate`];
  if (st === 'NOT_STARTED')
    return [`Lower-deduction certificate ${c.certNo} starts on ${c.validFrom}: TDS is deducted at the normal rate until then`];
  return [];
}

/** TCS settings on a customer: section and rate go together, and only when TCS applies. */
export function checkTcsConfig(c: {
  applicable: boolean;
  section: string | null;
  rate: number | null;
}): PartyProblem[] {
  const out: PartyProblem[] = [];
  if (c.applicable) {
    if (!c.section) out.push({ field: 'tcsSection', issue: 'tcsSection is required when TCS applies' });
    if (c.rate === null) out.push({ field: 'tcsRate', issue: 'tcsRate is required when TCS applies' });
  } else if (c.section || c.rate !== null) {
    out.push({ field: 'tcsApplicable', issue: 'tcsSection / tcsRate are only allowed when tcsApplicable is true' });
  }
  if (c.rate !== null && (c.rate < 0 || c.rate > 20))
    out.push({ field: 'tcsRate', issue: 'tcsRate must be between 0 and 20 (percent)' });
  return out;
}

/** Customer who deducts TDS from our receipts: the section is required when flagged, and only then. */
export function checkCustomerTdsConfig(deductsTds: boolean, section: string | null): PartyProblem[] {
  if (deductsTds && !section)
    return [{ field: 'deductsTdsSection', issue: 'deductsTdsSection is required when the customer deducts TDS' }];
  if (!deductsTds && section)
    return [{ field: 'deductsTdsSection', issue: 'deductsTdsSection is only allowed when deductsTds is true' }];
  return [];
}

/** Notes on a sales invoice from the customer's tax settings. TCS is not computed by the app (see audit). */
export function salesPartyTaxWarnings(c: {
  tcsApplicable: boolean;
  tcsSection: string | null;
  tcsRate: number | null;
  deductsTds: boolean;
  deductsTdsSection: string | null;
}): string[] {
  const out: string[] = [];
  if (c.tcsApplicable)
    out.push(
      `Customer is marked for TCS (${c.tcsSection}, ${c.tcsRate}%): this app does not compute TCS yet — collect and book it as your CA advises`,
    );
  if (c.deductsTds)
    out.push(
      `Customer deducts TDS (${c.deductsTdsSection}): expect a short payment and record the TDS on the receipt`,
    );
  return out;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
