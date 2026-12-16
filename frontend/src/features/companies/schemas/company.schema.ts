import { z } from 'zod';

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
  city: z
    .string()
    .trim()
    .min(1, 'City is required')
    .max(80, 'City must be at most 80 characters'),
  pincode: z
    .string()
    .trim()
    .regex(/^[1-9][0-9]{5}$/, 'Pincode must be 6 digits and cannot start with 0'),
  phone: z
    .string()
    .trim()
    .max(20, 'Phone must be at most 20 characters')
    .optional()
    .or(z.literal('')),
  email: z
    .string()
    .trim()
    .email('Enter a valid email address')
    .optional()
    .or(z.literal('')),
});

export const createCompanySchema = updateCompanyContactSchema.extend({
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
        .regex(/^[A-Z0-9]{2,10}$/, 'Abbreviation must be 2–10 uppercase letters or digits'),
    ),
  legalName: z
    .string()
    .trim()
    .min(1, 'Legal name is required')
    .max(140, 'Legal name must be at most 140 characters'),
  gstin: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().length(15, 'GSTIN must be exactly 15 characters')),
  stateCode: z
    .string()
    .trim()
    .regex(/^[0-9]{2}$/, 'State code must be 2 digits'),
  booksStartDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Books start date must be YYYY-MM-DD'),
});

export type UpdateCompanyContactFormValues = z.infer<typeof updateCompanyContactSchema>;
export type CreateCompanyFormValues = z.infer<typeof createCompanySchema>;

export const bankAccountSchema = z.object({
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
    .regex(/^[0-9]{6,20}$/, 'Account number must be 6–20 digits'),
  ifsc: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(
      z
        .string()
        .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'IFSC must be 11 characters (e.g. HDFC0001234)'),
    ),
  branch: z
    .string()
    .trim()
    .max(100, 'Branch must be at most 100 characters')
    .optional()
    .or(z.literal('')),
  isDefault: z.boolean(),
});

export type BankAccountFormValues = z.infer<typeof bankAccountSchema>;
