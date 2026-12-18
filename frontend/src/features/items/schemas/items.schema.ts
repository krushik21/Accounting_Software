import { z } from 'zod';

export const GST_RATE_OPTIONS = [0, 0.25, 3, 5, 12, 18, 28, 40] as const;

export const itemFormSchema = z
  .object({
    itemCode: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine(
        (v) => v === '' || /^[A-Z0-9][A-Z0-9-]{1,39}$/.test(v),
        'Code must be 2–40 chars (A–Z, 0–9, -) or leave blank to auto-generate',
      ),
    itemName: z
      .string()
      .trim()
      .regex(/^[^<>"\\]{1,140}$/, 'Item name must be 1–140 chars without < > " \\'),
    description: z.string().trim().max(2000).optional().or(z.literal('')),
    itemType: z.enum(['GOODS', 'SERVICE'], { message: 'Select item type' }),
    itemGroupId: z.string().uuid('Select an item group'),
    stockUomId: z.string().optional().or(z.literal('')),
    hsnCodeId: z.string().uuid('Select an HSN / SAC code'),
    canBuy: z.boolean(),
    canSell: z.boolean(),
    standardSellingRate: z
      .string()
      .optional()
      .or(z.literal(''))
      .refine(
        (v) => !v || v.trim() === '' || (!Number.isNaN(Number(v)) && Number(v) >= 0),
        'Selling rate must be a non-negative number',
      ),
    standardBuyingRate: z
      .string()
      .optional()
      .or(z.literal(''))
      .refine(
        (v) => !v || v.trim() === '' || (!Number.isNaN(Number(v)) && Number(v) >= 0),
        'Buying rate must be a non-negative number',
      ),
    trackLots: z.boolean(),
  })
  .superRefine((val, ctx) => {
    if (val.itemType === 'GOODS' && !val.stockUomId) {
      ctx.addIssue({
        code: 'custom',
        path: ['stockUomId'],
        message: 'Stock UOM is required for Goods',
      });
    }
    if (val.itemType === 'SERVICE' && val.trackLots) {
      ctx.addIssue({
        code: 'custom',
        path: ['trackLots'],
        message: 'Services cannot track lots',
      });
    }
  });

export const hsnFormSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(
      /^([0-9]{6}|[0-9]{8})$/,
      'HSN / SAC code must be 6 or 8 digits only (no letters or special characters)',
    ),
  description: z.string().trim().max(300, 'Description max 300 characters').optional().or(z.literal('')),
  gstRate: z.number({ message: 'Select GST rate' }),
  gstTreatment: z.enum(['TAXABLE', 'NIL_RATED', 'EXEMPT', 'NON_GST'], {
    message: 'Select GST treatment',
  }),
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid from must be YYYY-MM-DD'),
});

export type ItemFormValues = z.infer<typeof itemFormSchema>;
export type HsnFormValues = z.infer<typeof hsnFormSchema>;
