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

export const erpConnectionSchema = z.object({
  baseUrl: z
    .string()
    .trim()
    .min(1, 'Enter the ERPNext address')
    .refine(
      (v) => /^https?:\/\/[^\s/]+/i.test(v),
      'The address must start with https:// (for example https://erp.example.com)',
    ),
  siteName: z.string().trim().min(1, 'Enter the ERPNext site name'),
  apiKey: z.string().trim().min(1, 'Paste the API key from ERPNext'),
  apiSecret: z.string().trim().min(1, 'Paste the API secret from ERPNext'),
});

export const changeKeySchema = erpConnectionSchema.pick({ apiKey: true, apiSecret: true });
export type ChangeKeyFormValues = z.infer<typeof changeKeySchema>;

export const createCompanySchema = updateCompanyContactSchema
  .extend({
    connection: erpConnectionSchema,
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
