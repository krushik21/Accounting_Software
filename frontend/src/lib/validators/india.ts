import { isMoneyText } from '../money';

/**
 * Indian statutory identifier validators. Pure functions, shared by every form schema.
 * Rules mirror the backend (see backend/src/companies/gstin.ts) so the user sees the
 * problem while typing instead of after a failed save.
 */

/** GST state / UT codes -> names. Code 28 (old Andhra Pradesh) is retired; 97 = Other Territory. */
export const GST_STATES: Readonly<Record<string, string>> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
};

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const PINCODE_REGEX = /^[1-9][0-9]{5}$/;
export const UDYAM_REGEX = /^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$/;
/** Bank account numbers: 9–18 digits is the Indian norm; backend accepts up to 34 alphanumerics. */
export const BANK_ACCOUNT_REGEX = /^[0-9]{9,18}$/;

/** 4th character of a PAN = holder type. */
export const PAN_HOLDER_TYPES: Readonly<Record<string, string>> = {
  P: 'Individual',
  C: 'Company',
  H: 'Hindu Undivided Family',
  F: 'Firm / LLP',
  A: 'Association of Persons',
  B: 'Body of Individuals',
  G: 'Government',
  J: 'Artificial Juridical Person',
  L: 'Local Authority',
  T: 'Trust',
};

export function normalizeId(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}

export function isValidPan(pan: string): boolean {
  return PAN_REGEX.test(pan) && pan[3] in PAN_HOLDER_TYPES;
}

export function panHolderType(pan: string): string | null {
  return pan.length >= 4 ? (PAN_HOLDER_TYPES[pan[3]] ?? null) : null;
}

const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** GSTIN check character (15th), per the GSTN checksum rule. */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

/** Returns a human-readable problem, or null when the GSTIN is valid. */
export function gstinProblem(gstin: string): string | null {
  if (!GSTIN_REGEX.test(gstin)) {
    return 'GSTIN must be 15 characters in the format 24ABCDE1234F1Z5';
  }
  if (!(gstin.slice(0, 2) in GST_STATES)) {
    return `State code ${gstin.slice(0, 2)} is not a valid GST state code`;
  }
  if (!isValidPan(gstin.slice(2, 12))) {
    return 'The PAN inside this GSTIN (characters 3–12) is not valid';
  }
  if (gstinCheckChar(gstin.slice(0, 14)) !== gstin[14]) {
    return 'GSTIN check digit does not match — please re-check for a typing mistake';
  }
  return null;
}

export function isValidGstin(gstin: string): boolean {
  return gstinProblem(gstin) === null;
}

export function panFromGstin(gstin: string): string {
  return gstin.slice(2, 12);
}

export function stateNameFromCode(code: string): string | null {
  return GST_STATES[code] ?? null;
}

export function isValidIfsc(ifsc: string): boolean {
  return IFSC_REGEX.test(ifsc);
}

export function isValidPincode(pin: string): boolean {
  return PINCODE_REGEX.test(pin);
}

/**
 * Indian phone: 10-digit mobile (starts 6–9) with optional +91 / 0 / 91 prefix, or a landline
 * with STD code (0 + 2–4 digit STD + 6–8 digit number). Spaces and hyphens are ignored.
 */
export function isValidIndianPhone(raw: string): boolean {
  const v = raw.replace(/[\s-]/g, '');
  if (/^(\+91|91|0)?[6-9][0-9]{9}$/.test(v)) return true;
  return /^0[1-9][0-9]{1,3}[0-9]{6,8}$/.test(v) && v.length >= 10 && v.length <= 12;
}

export function isValidUdyam(value: string): boolean {
  return UDYAM_REGEX.test(value);
}

/** True for a real calendar date written YYYY-MM-DD. */
export function isRealIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** First day (YYYY-MM-DD) of the Indian financial year (1 April) containing `today`. */
export function currentFinancialYearStart(today: Date = new Date()): string {
  const y = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
  return `${y}-04-01`;
}

export function todayIso(now: Date = new Date()): string {
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

/** Mask all but the last 4 characters: 123456789012 -> ••••••••9012 */
export function maskAccountNumber(value: string): string {
  if (value.length <= 4) return value;
  return `${'•'.repeat(value.length - 4)}${value.slice(-4)}`;
}

/** Up to 2 decimals, non-negative, max 99,99,99,999.99. Empty string is "not provided". */
export function isValidMoneyInput(value: string): boolean {
  if (value.trim() === '') return true;
  return isMoneyText(value);
}

// ---------------------------------------------------------------------------
// GST rates (GST 2.0, 56th GST Council, effective 22-Sep-2025). Mirrors backend item-rules.ts.
// ---------------------------------------------------------------------------

export const GST_RATE_CUTOFF = '2025-09-22';
export const GST_RATE_OPTIONS = [0, 0.25, 3, 5, 12, 18, 28, 40] as const;
const LEGACY_GST_RATES: readonly number[] = [12, 28];
const NEW_GST_RATES: readonly number[] = [40];

/** Rates selectable for bills dated `validFrom`: 12/28 only before the cutoff, 40 only from it. */
export function gstRatesFor(validFrom: string): number[] {
  const afterCutoff = validFrom >= GST_RATE_CUTOFF;
  return GST_RATE_OPTIONS.filter((r) =>
    afterCutoff ? !LEGACY_GST_RATES.includes(r) : !NEW_GST_RATES.includes(r),
  );
}

export function gstRateProblem(rate: number, validFrom: string): string | null {
  if (LEGACY_GST_RATES.includes(rate) && validFrom >= GST_RATE_CUTOFF) {
    return `${rate}% was withdrawn from 22 Sep 2025 (GST 2.0). Use 5%, 18% or 40% for later dates`;
  }
  if (NEW_GST_RATES.includes(rate) && validFrom < GST_RATE_CUTOFF) {
    return `${rate}% applies only from 22 Sep 2025`;
  }
  return null;
}

/** Taxable rows must have a rate above 0; nil-rated, exempt and non-GST rows must have 0%. */
export function gstTreatmentProblem(treatment: string, rate: number): string | null {
  if (treatment === 'TAXABLE' && !(rate > 0)) return 'A taxable row needs a rate above 0%';
  if (treatment !== 'TAXABLE' && rate !== 0) {
    return 'Nil-rated, exempt and non-GST rows must have a 0% rate';
  }
  return null;
}

/** SAC (services) codes start with 99; goods HSN codes never do. */
export function hsnKindFromCode(code: string): 'GOODS' | 'SERVICE' {
  return code.startsWith('99') ? 'SERVICE' : 'GOODS';
}
