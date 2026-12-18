import { z } from 'zod';
import {
  GST_STATES,
  gstinProblem,
  isValidIfsc,
  isValidMoneyInput,
  isValidPan,
  isValidPincode,
  isValidUdyam,
  panFromGstin,
  panHolderType,
  BANK_ACCOUNT_REGEX,
} from '@/lib/validators/india';
import type { GstCategory, MsmeType, PartyKind, PartyType } from '../types/party.types';

export const GST_CATEGORY_OPTIONS: { value: GstCategory; label: string }[] = [
  { value: 'REGISTERED_REGULAR', label: 'Registered – Regular' },
  { value: 'REGISTERED_COMPOSITION', label: 'Registered – Composition' },
  { value: 'UNREGISTERED', label: 'Unregistered' },
  { value: 'SEZ', label: 'SEZ' },
  { value: 'OVERSEAS', label: 'Overseas' },
  { value: 'UIN_HOLDERS', label: 'UIN Holder' },
  { value: 'DEEMED_EXPORT', label: 'Deemed Export' },
  { value: 'TAX_DEDUCTOR', label: 'Tax Deductor (Govt.)' },
];

export const PARTY_TYPE_OPTIONS: { value: PartyType; label: string }[] = [
  { value: 'COMPANY', label: 'Company' },
  { value: 'PARTNERSHIP', label: 'Partnership / LLP' },
  { value: 'PROPRIETORSHIP', label: 'Proprietorship' },
  { value: 'INDIVIDUAL', label: 'Individual' },
];

export const MSME_OPTIONS: { value: MsmeType; label: string }[] = [
  { value: 'NONE', label: 'Not an MSME' },
  { value: 'MICRO', label: 'Micro' },
  { value: 'SMALL', label: 'Small' },
  { value: 'MEDIUM', label: 'Medium' },
];

/** Categories that must carry a GSTIN; the others (unregistered, overseas) have none. */
export const GSTIN_REQUIRED: readonly GstCategory[] = [
  'REGISTERED_REGULAR',
  'REGISTERED_COMPOSITION',
  'SEZ',
  'UIN_HOLDERS',
  'DEEMED_EXPORT',
  'TAX_DEDUCTOR',
];

const SAFE_TEXT = /^[^<>"\\]+$/;
const MOBILE = /^(\+91[- ]?)?[6-9][0-9]{9}$/;
const PHONE = /^[0-9+\- ()]{6,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** PAN that applies to the form: the one inside a valid GSTIN, else the typed one. */
export function effectivePan(gstin: string, pan: string): string {
  return gstin && !gstinProblem(gstin) ? panFromGstin(gstin) : pan;
}

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .refine((v) => !v || SAFE_TEXT.test(v), `${label} cannot contain < > " \\`);

export const partyFormShape = {
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(140, 'Name must be at most 140 characters')
    .regex(SAFE_TEXT, 'Name cannot contain < > " \\'),
  partyType: z.enum(['COMPANY', 'INDIVIDUAL', 'PARTNERSHIP', 'PROPRIETORSHIP']),
  groupId: z.string(),
  territoryId: z.string(),
  gstCategory: z.enum([
    'REGISTERED_REGULAR',
    'REGISTERED_COMPOSITION',
    'UNREGISTERED',
    'SEZ',
    'OVERSEAS',
    'UIN_HOLDERS',
    'DEEMED_EXPORT',
    'TAX_DEDUCTOR',
  ]),
  gstin: z.string(),
  pan: z.string(),
  paymentTermsId: z.string(),
  creditLimit: z.string(),
  notes: optionalText(2000, 'Notes'),
  tdsCategoryId: z.string(),
  reverseCharge: z.boolean(),
  msmeType: z.enum(['NONE', 'MICRO', 'SMALL', 'MEDIUM']),
  udyamNo: z.string(),
  // first billing address and main contact (create only)
  billLine1: z.string().trim(),
  billLine2: z.string().trim(),
  billCity: z.string().trim(),
  billState: z.string(),
  billPincode: z.string().trim(),
  contactFirstName: z.string().trim(),
  contactLastName: z.string().trim(),
  contactMobile: z.string().trim(),
  contactEmail: z.string().trim(),
};

export type PartyFormValues = z.infer<z.ZodObject<typeof partyFormShape>>;

/** The form for a customer or a supplier; `create` also validates the first address and contact. */
export function partyFormSchema(kind: PartyKind, create: boolean) {
  return z.object(partyFormShape).superRefine((v, ctx) => {
    const add = (path: keyof PartyFormValues, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });

    // ---- GST + PAN ----
    const gstin = v.gstin.trim().toUpperCase();
    const pan = v.pan.trim().toUpperCase();
    const needsGstin = GSTIN_REQUIRED.includes(v.gstCategory);
    let gstinOk = false;
    if (needsGstin) {
      if (!gstin) add('gstin', 'GSTIN is required for this GST category');
      else {
        const problem = gstinProblem(gstin);
        if (problem) add('gstin', problem);
        else gstinOk = true;
      }
    } else if (gstin) {
      add('gstin', 'An unregistered or overseas party has no GSTIN');
    }
    if (pan) {
      if (!isValidPan(pan)) {
        add(
          'pan',
          /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)
            ? `The 4th PAN character "${pan[3]}" is not a valid holder type`
            : 'PAN must be 10 characters like ABCPE1234F',
        );
      } else if (gstinOk && panFromGstin(gstin) !== pan) {
        add('pan', 'PAN must match characters 3–12 of the GSTIN');
      }
    }
    const havePan = Boolean(effectivePan(gstinOk ? gstin : '', pan));

    // Supplier group is required; a customer without one takes the company default group.
    if (kind === 'supplier' && !v.groupId) add('groupId', 'Select a supplier group');

    // ---- money, terms ----
    if (v.creditLimit && !isValidMoneyInput(v.creditLimit)) {
      add('creditLimit', 'Credit limit must be a non-negative amount with at most 2 decimals');
    }

    // ---- supplier-only tax rules ----
    if (kind === 'supplier') {
      if (v.tdsCategoryId && !havePan) {
        add('pan', 'PAN is required when a TDS section is set (no PAN = TDS at the higher rate)');
      }
      if (v.msmeType !== 'NONE' && !v.udyamNo.trim()) {
        add('udyamNo', 'Udyam number is required for an MSME supplier');
      }
      if (v.msmeType === 'NONE' && v.udyamNo.trim()) {
        add('udyamNo', 'Choose the MSME type, or clear the Udyam number');
      }
      if (v.udyamNo.trim() && !isValidUdyam(v.udyamNo.trim().toUpperCase())) {
        add('udyamNo', 'Udyam number must look like UDYAM-GJ-22-0012345');
      }
    }

    if (!create) return;

    // ---- first billing address ----
    if (v.billLine1.length < 2) add('billLine1', 'Enter the address (at least 2 characters)');
    if (v.billLine1 && !SAFE_TEXT.test(v.billLine1)) add('billLine1', 'Cannot contain < > " \\');
    if (v.billLine2 && !SAFE_TEXT.test(v.billLine2)) add('billLine2', 'Cannot contain < > " \\');
    if (v.billCity.length < 2) add('billCity', 'Enter the city');
    if (!v.billState) add('billState', 'Select the state');
    else if (!(v.billState in GST_STATES)) add('billState', 'Not a valid GST state');
    else if (gstinOk && gstin.slice(0, 2) !== v.billState) {
      add(
        'billState',
        `GSTIN is registered in ${GST_STATES[gstin.slice(0, 2)]}; the main billing address must be in the same state`,
      );
    }
    if (!isValidPincode(v.billPincode)) add('billPincode', 'Pincode must be 6 digits');

    // ---- optional main contact ----
    const anyContact = v.contactFirstName || v.contactLastName || v.contactMobile || v.contactEmail;
    if (anyContact && !v.contactFirstName) add('contactFirstName', 'Enter the contact name');
    if (v.contactMobile && !MOBILE.test(v.contactMobile)) {
      add('contactMobile', 'Mobile must be a 10-digit number starting 6–9');
    }
    if (v.contactEmail && !EMAIL.test(v.contactEmail)) {
      add('contactEmail', 'Enter a valid email address');
    }
  });
}

export function panHolderHint(pan: string): string | null {
  return pan.length >= 4 && isValidPan(pan) ? panHolderType(pan) : null;
}

// ---------- child records ----------

export const addressFormSchema = z
  .object({
    addressType: z.enum(['BILLING', 'SHIPPING']),
    addressTitle: z.string().trim().max(100, 'At most 100 characters'),
    line1: z.string().trim().min(2, 'Enter the address').max(140, 'At most 140 characters'),
    line2: z.string().trim().max(140, 'At most 140 characters'),
    city: z.string().trim().min(2, 'Enter the city').max(60, 'At most 60 characters'),
    stateCode: z.string().refine((s) => s in GST_STATES, 'Select the state'),
    pincode: z.string().trim().refine(isValidPincode, 'Pincode must be 6 digits'),
    gstin: z.string(),
    isPrimary: z.boolean(),
  })
  .superRefine((v, ctx) => {
    const gstin = v.gstin.trim().toUpperCase();
    if (gstin) {
      const problem = gstinProblem(gstin);
      if (problem) ctx.addIssue({ code: 'custom', path: ['gstin'], message: problem });
      else if (gstin.slice(0, 2) !== v.stateCode)
        ctx.addIssue({
          code: 'custom',
          path: ['gstin'],
          message: 'GSTIN state does not match the address state',
        });
    }
    for (const f of ['line1', 'line2', 'city', 'addressTitle'] as const) {
      if (v[f] && !SAFE_TEXT.test(v[f]))
        ctx.addIssue({ code: 'custom', path: [f], message: 'Cannot contain < > " \\' });
    }
  });
export type AddressFormValues = z.infer<typeof addressFormSchema>;

export const contactFormSchema = z.object({
  firstName: z.string().trim().min(1, 'Enter the first name').max(60, 'At most 60 characters'),
  lastName: z.string().trim().max(60, 'At most 60 characters'),
  email: z
    .string()
    .trim()
    .refine((v) => !v || EMAIL.test(v), 'Enter a valid email address'),
  mobile: z
    .string()
    .trim()
    .refine((v) => !v || MOBILE.test(v), 'Mobile must be a 10-digit number starting 6–9'),
  phone: z
    .string()
    .trim()
    .refine((v) => !v || PHONE.test(v), 'Phone must be 6–20 digits (spaces, +, -, ( ) allowed)'),
  isPrimary: z.boolean(),
});
export type ContactFormValues = z.infer<typeof contactFormSchema>;

export function bankFormSchema(editing: boolean) {
  return z
    .object({
      bankName: z.string().trim().min(2, 'Enter the bank name').max(100, 'At most 100 characters'),
      accountHolderName: z
        .string()
        .trim()
        .min(2, 'Enter the account holder name')
        .max(100, 'At most 100 characters'),
      accountNumber: z.string().trim(),
      confirmAccountNumber: z.string().trim(),
      ifsc: z.string().trim(),
      branch: z.string().trim().max(100, 'At most 100 characters'),
      isDefault: z.boolean(),
    })
    .superRefine((v, ctx) => {
      const ifsc = v.ifsc.toUpperCase();
      if (!isValidIfsc(ifsc))
        ctx.addIssue({
          code: 'custom',
          path: ['ifsc'],
          message: 'IFSC must look like HDFC0001234',
        });
      // When editing, a blank number means "keep the saved one".
      if (!editing || v.accountNumber) {
        if (!BANK_ACCOUNT_REGEX.test(v.accountNumber))
          ctx.addIssue({
            code: 'custom',
            path: ['accountNumber'],
            message: 'Account number must be 9–18 digits',
          });
        else if (v.confirmAccountNumber !== v.accountNumber)
          ctx.addIssue({
            code: 'custom',
            path: ['confirmAccountNumber'],
            message: 'Account numbers do not match',
          });
      }
    });
}
export type BankFormValues = z.infer<ReturnType<typeof bankFormSchema>>;
