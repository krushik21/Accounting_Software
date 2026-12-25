import { z } from 'zod';
import { isValidUdyam } from '@/lib/validators/india';

export const paymentTermsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80, 'Name must be at most 80 characters'),
  creditDays: z
    .number({ message: 'Enter credit days between 0 and 365' })
    .int('Credit days must be a whole number')
    .min(0, 'Credit days must be at least 0')
    .max(365, 'Credit days cannot exceed 365'),
  discountPercent: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || (/^\d{1,2}(\.\d{1,2})?$/.test(v) && Number(v) > 0 && Number(v) <= 20),
      'Enter a percentage up to 20',
    ),
  discountDays: z
    .string()
    .trim()
    .refine((v) => v === '' || (/^\d{1,3}$/.test(v) && Number(v) <= 365), 'Enter days from 0 to 365'),
  isDefault: z.boolean(),
}).refine((v) => (v.discountPercent === '') === (v.discountDays === ''), {
  message: 'Enter both the percentage and the days, or neither',
  path: ['discountDays'],
});

export const listEntrySchema = z.object({
  name: z
    .string()
    .trim()
    .regex(/^[^<>"\\]{1,100}$/, 'Name must be 1–100 characters without < > " \\'),
  wholeNumberOnly: z.boolean(),
});

const tolerance = z
  .string()
  .trim()
  .refine(
    (v) => v === '' || (/^\d{1,2}(\.\d{1,2})?$/.test(v) && Number(v) <= 20),
    'Enter a percentage from 0 to 20',
  );

export const companySettingsSchema = z.object({
  bankTransferAccountId: z.string().optional().or(z.literal('')),
  chequeAccountId: z.string().optional().or(z.literal('')),
  upiAccountId: z.string().optional().or(z.literal('')),
  defaultCustomerGroupId: z.string().optional().or(z.literal('')),
  defaultTerritoryId: z.string().optional().or(z.literal('')),
  poRequiredForPurchaseInvoice: z.boolean(),
  soRequiredForSalesInvoice: z.boolean(),
  supplierBillNoUnique: z.boolean(),
  negativeStockAllowed: z.boolean(),
  billQtyTolerancePercent: tolerance,
  receiptQtyTolerancePercent: tolerance,
  deliveryQtyTolerancePercent: tolerance,
  booksLockedUntil: z.string().optional().or(z.literal('')),
  gstRoundOffPerComponent: z.boolean(),
  termsAndConditions: z
    .string()
    .max(4000, 'Terms & Conditions max 4000 characters')
    .optional()
    .or(z.literal('')),
  msmeUdyamNo: z
    .string()
    .transform((v) => v.trim().toUpperCase())
    .refine((v) => v === '' || isValidUdyam(v), 'Udyam number must look like UDYAM-GJ-22-0012345')
    .optional(),
  lutNo: z
    .string()
    .transform((v) => v.trim().toUpperCase())
    .refine(
      (v) => v === '' || /^[A-Z0-9][A-Z0-9/-]{4,39}$/.test(v),
      'LUT / ARN must be 5–40 letters, digits, / or -',
    )
    .optional(),
  printBankAccountId: z.string().optional().or(z.literal('')),
});

export type PaymentTermsFormValues = z.infer<typeof paymentTermsSchema>;
export type ListEntryFormValues = z.infer<typeof listEntrySchema>;
export type CompanySettingsFormValues = z.infer<typeof companySettingsSchema>;
