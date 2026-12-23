import { GST_STATE_CODES, panFromGstin, validateGstin } from '../../companies/gstin.js';

/** SHARED party rules (customers and suppliers, agreed 2026-12-15). Each function returns a list of problems (empty = valid). */

/** India Compliance GST categories (party "GST Category"). */
export const GST_CATEGORIES = [
  'REGISTERED_REGULAR',
  'REGISTERED_COMPOSITION',
  'UNREGISTERED',
  'SEZ',
  'OVERSEAS',
  'UIN_HOLDERS',
  'DEEMED_EXPORT',
  'TAX_DEDUCTOR',
] as const;
export type GstCategory = (typeof GST_CATEGORIES)[number];

/** Our value → India Compliance's gst_category text in ERPNext. */
/**
 * ERPNext knows three party types only, so the app offers those three. PROPRIETORSHIP stays in the
 * database type but can no longer be chosen; an old row would go as Individual.
 */
export const PARTY_TYPE_ERP: Record<string, string> = {
  COMPANY: 'Company',
  INDIVIDUAL: 'Individual',
  PARTNERSHIP: 'Partnership',
  PROPRIETORSHIP: 'Individual',
};

export const GST_CATEGORY_ERP: Record<GstCategory, string> = {
  REGISTERED_REGULAR: 'Registered Regular',
  REGISTERED_COMPOSITION: 'Registered Composition',
  UNREGISTERED: 'Unregistered',
  SEZ: 'SEZ',
  OVERSEAS: 'Overseas',
  UIN_HOLDERS: 'UIN Holders',
  DEEMED_EXPORT: 'Deemed Export',
  TAX_DEDUCTOR: 'Tax Deductor',
};

/** Categories that must have a GSTIN; UNREGISTERED and OVERSEAS have none. */
export const GSTIN_REQUIRED: readonly GstCategory[] = [
  'REGISTERED_REGULAR',
  'REGISTERED_COMPOSITION',
  'SEZ',
  'UIN_HOLDERS',
  'DEEMED_EXPORT',
  'TAX_DEDUCTOR',
];

export const PAN_FORMAT = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
/** 4th PAN character = holder type: P person, C company, H HUF, F firm/LLP, A AOP, T trust, B BOI, G government, J juridical person, L local authority. */
export const PAN_HOLDER_TYPES = 'PCHFATBGJL';

export interface Problem {
  field: string;
  issue: string;
}

/** Party GST details: category, GSTIN (format, check digit, state) and PAN (from the GSTIN when there is one). */
export function checkPartyGst(
  category: GstCategory,
  gstin: string | null | undefined,
  pan: string | null | undefined,
): Problem[] {
  const out: Problem[] = [];
  if (GSTIN_REQUIRED.includes(category)) {
    if (!gstin)
      out.push({ field: 'gstin', issue: `gstin is required for GST category ${category}` });
    else
      for (const issue of validateGstin(gstin, gstin.slice(0, 2)))
        out.push({ field: 'gstin', issue });
  } else if (gstin) {
    out.push({ field: 'gstin', issue: `a ${category} party has no GSTIN` });
  }
  if (pan && !PAN_FORMAT.test(pan))
    out.push({ field: 'pan', issue: 'pan must be 10 characters like ABCDE1234F' });
  else if (pan && !PAN_HOLDER_TYPES.includes(pan[3]!))
    out.push({ field: 'pan', issue: `pan 4th character "${pan[3]}" is not a valid holder type (P, C, H, F, A, T, B, G, J, L)` });
  if (pan && gstin && !out.length && panFromGstin(gstin) !== pan)
    out.push({ field: 'pan', issue: 'pan must match characters 3–12 of the GSTIN' });
  return out;
}

/** PAN to store: the one in the GSTIN, else the typed one. */
export function partyPan(gstin: string | null | undefined, pan: string | null | undefined) {
  return gstin ? panFromGstin(gstin) : (pan ?? null);
}

export interface AddressLike {
  addressType: 'BILLING' | 'SHIPPING';
  stateCode: string;
  gstin?: string | null;
  isPrimary?: boolean | null;
  isActive?: boolean | null;
}

/** One address: valid GST state; a GSTIN must be valid, in that state, and belong to the party's PAN. */
export function checkAddress(
  a: AddressLike,
  partyPanValue: string | null,
  prefix = 'address',
): Problem[] {
  const out: Problem[] = [];
  if (!GST_STATE_CODES.has(a.stateCode))
    out.push({ field: `${prefix}.stateCode`, issue: 'stateCode is not a valid GST state code' });
  if (a.gstin) {
    for (const issue of validateGstin(a.gstin, a.stateCode))
      out.push({ field: `${prefix}.gstin`, issue });
    if (partyPanValue && panFromGstin(a.gstin) !== partyPanValue)
      out.push({
        field: `${prefix}.gstin`,
        issue: 'gstin must belong to the same PAN as the party',
      });
  }
  return out;
}

/** Active addresses: exactly one main BILLING address, at most one main SHIPPING address. */
export function checkAddressSet(addresses: AddressLike[]): Problem[] {
  const active = addresses.filter((a) => a.isActive !== false);
  const primary = (t: 'BILLING' | 'SHIPPING') =>
    active.filter((a) => a.addressType === t && a.isPrimary).length;
  const out: Problem[] = [];
  if (primary('BILLING') !== 1)
    out.push({
      field: 'addresses',
      issue: 'exactly one main (isPrimary) BILLING address is required',
    });
  if (primary('SHIPPING') > 1)
    out.push({ field: 'addresses', issue: 'at most one main (isPrimary) SHIPPING address' });
  return out;
}

/** Active contacts: at most one primary. */
export function checkContactSet(
  contacts: { isPrimary?: boolean | null; isActive?: boolean | null }[],
) {
  const n = contacts.filter((c) => c.isActive !== false && c.isPrimary).length;
  return n > 1 ? [{ field: 'contacts', issue: 'at most one main (isPrimary) contact' }] : [];
}

/** When no BILLING address is marked as the main one, the first BILLING address becomes it. */
export function defaultPrimaries<T extends { addressType: string; isPrimary?: boolean }>(
  list: T[],
): T[] {
  if (list.some((a) => a.addressType === 'BILLING' && a.isPrimary)) return list;
  const first = list.findIndex((a) => a.addressType === 'BILLING');
  return list.map((a, i) => (i === first ? { ...a, isPrimary: true } : a));
}
