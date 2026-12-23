import { z } from 'zod';
import {
  BANK_ACCOUNT_REGEX,
  GST_STATES,
  gstinProblem,
  isRealIsoDate,
  isValidIfsc,
  isValidIndianPhone,
  isValidPincode,
  normalizeId,
} from '@/lib/validators/india';

export const updateCompanyContactSchema = z.object({
  addressLine1: z
    .string()
    .trim()
    .min(1, 'Address line 1 is required')
    .max(140, 'Address line 1 must be at most 140 characters'),
  addressLine2: z
    .string()
    .trim()
    .max(140, 'Address line 2 must be at most 140 characters')
    .optional()
    .or(z.literal('')),
  city: z.string().trim().min(1, 'City is required').max(80, 'City must be at most 80 characters'),
  pincode: z
    .string()
    .trim()
    .refine(isValidPincode, 'Pincode must be 6 digits and cannot start with 0 (e.g. 395003)'),
  phone: z
    .string()
    .trim()
    .max(20, 'Phone must be at most 20 characters')
    .refine(
      (v) => v === '' || isValidIndianPhone(v),
      'Enter a 10-digit mobile (starting 6–9, optional +91) or a landline with STD code',
    )
    .optional()
    .or(z.literal('')),
  email: z.string().trim().email('Enter a valid email address').optional().or(z.literal('')),
});

/** A site name as ERPNext uses it, for example acme.example.com. */
export const siteNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter the ERPNext site name')
  .max(140, 'The site name must be at most 140 characters')
  .regex(
    /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/,
    'The site name can only have letters, digits, dots, hyphens and underscores (for example acme.example.com)',
  );

export const erpConnectionSchema = z.object({
  baseUrl: z
    .string()
    .trim()
    .min(1, 'Enter the ERPNext address')
    .refine(
      (v) => /^https?:\/\/[^\s/]+/i.test(v),
      'The address must start with https:// (for example https://erp.example.com)',
    ),
  siteName: siteNameSchema,
  apiKey: z.string().trim().min(1, 'Paste the API key from ERPNext'),
  apiSecret: z.string().trim().min(1, 'Paste the API secret from ERPNext'),
});

export const changeKeySchema = erpConnectionSchema.pick({ apiKey: true, apiSecret: true });
export type ChangeKeyFormValues = z.infer<typeof changeKeySchema>;
export type ConnectCompanyFormValues = z.infer<typeof erpConnectionSchema>;

export const createCompanySchema = updateCompanyContactSchema
  .extend({
    erpSiteName: siteNameSchema,
    name: z
      .string()
      .trim()
      .min(1, 'Company name is required')
      .max(140, 'Company name must be at most 140 characters'),
    abbreviation: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .pipe(
        z
          .string()
          .regex(
            /^[A-Z0-9]{2,10}$/,
            'Abbreviation must be 2–10 letters or digits (no spaces or special characters)',
          ),
      ),
    legalName: z
      .string()
      .trim()
      .min(1, 'Legal name is required')
      .max(140, 'Legal name must be at most 140 characters'),
    gstin: z
      .string()
      .transform(normalizeId)
      .superRefine((v, ctx) => {
        const problem = gstinProblem(v);
        if (problem) ctx.addIssue({ code: 'custom', message: problem });
      }),
    stateCode: z
      .string()
      .trim()
      .refine((v) => v in GST_STATES, 'Select a valid GST state (derived from the GSTIN)'),
    booksStartDate: z
      .string()
      .trim()
      .refine(isRealIsoDate, 'Enter a valid date')
      .refine(
        (v) => v >= '2017-07-01',
        'Books cannot start before GST came into force (1 Jul 2017)',
      ),
  })
  .superRefine((val, ctx) => {
    if (val.gstin.length === 15 && val.gstin.slice(0, 2) !== val.stateCode) {
      ctx.addIssue({
        code: 'custom',
        path: ['stateCode'],
        message: 'State must match the first two digits of the GSTIN',
      });
    }
  });

export type UpdateCompanyContactFormValues = z.infer<typeof updateCompanyContactSchema>;
export type CreateCompanyFormValues = z.infer<typeof createCompanySchema>;

export const bankAccountSchema = z
  .object({
    bankName: z
      .string()
      .trim()
      .min(2, 'Bank name must be at least 2 characters')
      .max(100, 'Bank name must be at most 100 characters'),
    accountName: z
      .string()
      .trim()
      .regex(/^[^<>"\\]{2,80}$/, 'Account name must be 2–80 characters without < > " \\'),
    accountNumber: z
      .string()
      .trim()
      .regex(
        BANK_ACCOUNT_REGEX,
        'Account number must be 9–18 digits only (no spaces or special characters)',
      ),
    confirmAccountNumber: z.string().trim(),
    ifsc: z
      .string()
      .transform(normalizeId)
      .refine(
        isValidIfsc,
        'IFSC must be 11 characters: 4 bank letters, 0, then 6 letters/digits (e.g. SBIN0001234)',
      ),
    branch: z
      .string()
      .trim()
      .max(100, 'Branch must be at most 100 characters')
      .optional()
      .or(z.literal('')),
    isDefault: z.boolean(),
  })
  .superRefine((val, ctx) => {
    if (val.confirmAccountNumber !== val.accountNumber) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmAccountNumber'],
        message: 'Account numbers do not match',
      });
    }
  });

export type BankAccountFormValues = z.infer<typeof bankAccountSchema>;

/** The name the bank's ledger gets in the books when the person does not type one. */
export function ledgerNameFor(v: { bankName: string; accountName: string }): string {
  const typed = v.accountName.trim();
  if (typed) return typed;
  const bank = v.bankName.trim();
  return bank ? `${bank} A/c`.slice(0, 80) : '';
}

/** True when any bank field has been touched: the bank part is then checked as a whole. */
export function hasBankDetails(v: {
  bankName: string;
  accountName: string;
  accountNumber: string;
  confirmAccountNumber: string;
  ifsc: string;
  branch: string;
}): boolean {
  return [
    v.bankName,
    v.accountName,
    v.accountNumber,
    v.confirmAccountNumber,
    v.ifsc,
    v.branch,
  ].some((field) => field.trim() !== '');
}

/**
 * The optional business details after the books are ready. The bank part may stay completely empty
 * (then no bank account is made); once anything is typed, the same rules as the Bank Accounts form
 * apply. The payment terms are filled in already (Net 30) and only need to be valid.
 */
export const businessSetupSchema = z
  .object({
    bankName: z.string().trim(),
    accountName: z.string().trim(),
    accountNumber: z.string().trim(),
    confirmAccountNumber: z.string().trim(),
    ifsc: z.string(),
    branch: z.string().trim(),
    termsName: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(80, 'Name must be at most 80 characters'),
    creditDays: z
      .number({ message: 'Enter credit days between 0 and 365' })
      .int('Credit days must be a whole number')
      .min(0, 'Credit days must be at least 0')
      .max(365, 'Credit days cannot exceed 365'),
  })
  .superRefine((v, ctx) => {
    if (!hasBankDetails(v)) return;
    const checked = bankAccountSchema.safeParse({
      ...v,
      accountName: ledgerNameFor(v),
      isDefault: true,
    });
    if (checked.success) return;
    for (const issue of checked.error.issues) {
      // The ledger name is optional here (it is made from the bank name), so a missing one is not an error.
      if (issue.path[0] === 'accountName' && v.accountName.trim() === '') continue;
      ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message });
    }
  });

export type BusinessSetupFormValues = z.infer<typeof businessSetupSchema>;
