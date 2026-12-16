import { z } from 'zod';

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
  isDefault: z.boolean(),
});

export const listEntrySchema = z.object({
  name: z
    .string()
    .trim()
    .regex(/^[^<>"\\]{1,100}$/, 'Name must be 1–100 characters without < > " \\'),
  wholeNumberOnly: z.boolean(),
});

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
  gstRoundOffPerComponent: z.boolean(),
  termsAndConditions: z.string().max(4000, 'Terms & Conditions max 4000 characters').optional().or(z.literal('')),
  msmeUdyamNo: z.string().trim().max(40, 'MSME Udyam No max 40 characters').optional().or(z.literal('')),
  lutNo: z.string().trim().max(40, 'LUT No max 40 characters').optional().or(z.literal('')),
  printBankAccountId: z.string().optional().or(z.literal('')),
});

export type PaymentTermsFormValues = z.infer<typeof paymentTermsSchema>;
export type ListEntryFormValues = z.infer<typeof listEntrySchema>;
export type CompanySettingsFormValues = z.infer<typeof companySettingsSchema>;
