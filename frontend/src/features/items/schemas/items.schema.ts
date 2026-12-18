import { z } from 'zod';
import { paiseFromText } from '@/lib/money';
import {
  GST_RATE_OPTIONS,
  gstRateProblem,
  gstTreatmentProblem,
  isRealIsoDate,
  isValidMoneyInput,
} from '@/lib/validators/india';

export { GST_RATE_OPTIONS };

const SAFE_TEXT = /^[^<>"\\]+$/;

const moneyField = (label: string) =>
  z
    .string()
    .optional()
    .or(z.literal(''))
    .refine(
      (v) => !v || isValidMoneyInput(v),
      `${label} must be a non-negative amount with at most 2 decimals`,
    );

export const itemUnitSchema = z.object({
  uomId: z.string().uuid('Select a unit'),
  conversionFactor: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || (/^\d{1,9}(\.\d{1,6})?$/.test(v) && Number(v) > 0),
      'Conversion must be a positive number (max 6 decimals)',
    ),
  isVariable: z.boolean(),
});

export const itemFormSchema = z
  .object({
    itemCode: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine(
        (v) => v === '' || /^[A-Z0-9][A-Z0-9-]{0,39}$/.test(v),
        'Code can have up to 40 letters, digits or - (starting with a letter or digit). Leave blank to auto-generate',
      ),
    itemName: z
      .string()
      .trim()
      .min(1, 'Item name is required')
      .max(140, 'Item name must be at most 140 characters')
      .regex(SAFE_TEXT, 'Item name cannot contain < > " \\'),
    description: z
      .string()
      .trim()
      .max(2000, 'Description max 2000 characters')
      .optional()
      .or(z.literal('')),
    itemType: z.enum(['GOODS', 'SERVICE'], { message: 'Select item type' }),
    itemGroupId: z.string().uuid('Select an item group'),
    stockUomId: z.string().optional().or(z.literal('')),
    hsnCodeId: z.string().uuid('Select an HSN / SAC code'),
    canBuy: z.boolean(),
    itcBlocked: z.boolean(),
    canSell: z.boolean(),
    standardSellingRate: moneyField('Selling rate'),
    standardBuyingRate: moneyField('Buying rate'),
    trackLots: z.boolean(),
    hasVariants: z.boolean(),
    attributeIds: z.array(z.string().uuid()).max(5, 'At most 5 variant options'),
    units: z.array(itemUnitSchema).max(10, 'At most 10 extra units'),
  })
  .superRefine((val, ctx) => {
    if (val.itemType === 'GOODS' && !val.stockUomId) {
      ctx.addIssue({
        code: 'custom',
        path: ['stockUomId'],
        message: 'Stock UOM is required for Goods',
      });
    }
    if (val.itemType === 'SERVICE') {
      if (val.trackLots) {
        ctx.addIssue({
          code: 'custom',
          path: ['trackLots'],
          message: 'Services cannot track lots',
        });
      }
      if (val.hasVariants) {
        ctx.addIssue({
          code: 'custom',
          path: ['hasVariants'],
          message: 'Services cannot have variants',
        });
      }
    }
    if (!val.canBuy && !val.canSell) {
      ctx.addIssue({
        code: 'custom',
        path: ['canSell'],
        message: 'An item must be buyable or sellable (or both)',
      });
    }
    if (val.hasVariants && val.attributeIds.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['attributeIds'],
        message: 'Choose at least one option (e.g. Colour, Size) for a main item',
      });
    }
    const seen = new Set<string>();
    val.units.forEach((u, i) => {
      if (u.uomId && u.uomId === val.stockUomId) {
        ctx.addIssue({
          code: 'custom',
          path: ['units', i, 'uomId'],
          message: 'This is already the stock unit',
        });
      }
      if (u.uomId && seen.has(u.uomId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['units', i, 'uomId'],
          message: 'Each unit can be added only once',
        });
      }
      seen.add(u.uomId);
      if (!u.isVariable && u.conversionFactor === '') {
        ctx.addIssue({
          code: 'custom',
          path: ['units', i, 'conversionFactor'],
          message: 'Enter the conversion, or mark the unit as variable',
        });
      }
    });
  });

export const hsnRateRowSchema = z
  .object({
    validFrom: z.string().refine(isRealIsoDate, 'Enter a valid date'),
    minNetRate: z
      .string()
      .trim()
      .refine(
        (v) => v === '' || isValidMoneyInput(v),
        'From-rate must be an amount with max 2 decimals',
      ),
    maxNetRate: z
      .string()
      .trim()
      .refine(
        (v) => v === '' || isValidMoneyInput(v),
        'Up-to rate must be an amount with max 2 decimals',
      ),
    gstRate: z.number({ message: 'Select GST rate' }),
    gstTreatment: z.enum(['TAXABLE', 'NIL_RATED', 'EXEMPT', 'NON_GST'], {
      message: 'Select GST treatment',
    }),
  })
  .superRefine((row, ctx) => {
    const rateIssue = gstRateProblem(row.gstRate, row.validFrom);
    if (rateIssue) ctx.addIssue({ code: 'custom', path: ['gstRate'], message: rateIssue });
    const treatmentIssue = gstTreatmentProblem(row.gstTreatment, row.gstRate);
    if (treatmentIssue) {
      ctx.addIssue({ code: 'custom', path: ['gstTreatment'], message: treatmentIssue });
    }
    const min = paiseFromText(row.minNetRate) ?? 0;
    const max = paiseFromText(row.maxNetRate);
    if (max !== null && max <= min) {
      ctx.addIssue({
        code: 'custom',
        path: ['maxNetRate'],
        message: 'Up-to rate must be more than the from-rate',
      });
    }
  });

export const hsnFormSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(
        /^([0-9]{6}|[0-9]{8})$/,
        'HSN / SAC code must be 6 or 8 digits only (no letters or special characters)',
      ),
    description: z
      .string()
      .trim()
      .refine(
        (v) => v === '' || (v.length >= 2 && v.length <= 300 && SAFE_TEXT.test(v)),
        'Description must be 2–300 characters without < > " \\',
      )
      .optional(),
    rates: z
      .array(hsnRateRowSchema)
      .min(1, 'Add at least one GST rate')
      .max(20, 'At most 20 rate rows'),
  })
  .superRefine((val, ctx) => {
    // Same-date rows must not overlap in price band (both ends included).
    const hi = (r: (typeof val.rates)[number]) =>
      paiseFromText(r.maxNetRate) ?? Number.POSITIVE_INFINITY;
    const lo = (r: (typeof val.rates)[number]) => paiseFromText(r.minNetRate) ?? 0;
    val.rates.forEach((a, i) => {
      for (let j = 0; j < i; j++) {
        const b = val.rates[j];
        if (a.validFrom === b.validFrom && lo(a) <= hi(b) && lo(b) <= hi(a)) {
          ctx.addIssue({
            code: 'custom',
            path: ['rates', i, 'minNetRate'],
            message: `Price band overlaps row ${j + 1} for the same date`,
          });
          break;
        }
      }
    });
  });

export const addRateFormSchema = hsnRateRowSchema;

export type ItemFormValues = z.infer<typeof itemFormSchema>;
export type HsnFormValues = z.infer<typeof hsnFormSchema>;
export type HsnRateRowValues = z.infer<typeof hsnRateRowSchema>;
