import { z } from 'zod';

const valueText = z
  .string()
  .trim()
  .min(1, 'Value is required')
  .max(60, 'Max 60 characters')
  .regex(/^[^<>"\\]+$/, 'Cannot contain < > " \\');

export const attributeValueSchema = z.object({
  value: valueText,
  abbreviation: z
    .string()
    .transform((v) => v.trim().toUpperCase())
    .refine((v) => /^[A-Z0-9]{1,10}$/.test(v), 'Short form: 1–10 letters or digits'),
});

const numberText = (label: string) =>
  z
    .string()
    .trim()
    .refine(
      (v) => v === '' || /^\d{1,9}(\.\d{1,3})?$/.test(v),
      `${label} must be a number (max 3 decimals)`,
    );

function checkValues(
  values: { value: string; abbreviation: string }[],
  ctx: z.RefinementCtx,
  existing: { value: string; abbreviation: string }[] = [],
) {
  const names = new Set(existing.map((v) => v.value.toLowerCase()));
  const abbrs = new Set(existing.map((v) => v.abbreviation.toUpperCase()));
  values.forEach((v, i) => {
    if (names.has(v.value.toLowerCase())) {
      ctx.addIssue({
        code: 'custom',
        path: ['values', i, 'value'],
        message: 'This value already exists',
      });
    }
    if (abbrs.has(v.abbreviation)) {
      ctx.addIssue({
        code: 'custom',
        path: ['values', i, 'abbreviation'],
        message: 'Short form already used',
      });
    }
    names.add(v.value.toLowerCase());
    abbrs.add(v.abbreviation);
  });
}

function checkRange(
  val: { fromRange: string; toRange: string; increment: string },
  ctx: z.RefinementCtx,
) {
  const from = Number(val.fromRange);
  const to = Number(val.toRange);
  const step = Number(val.increment);
  if (val.fromRange === '')
    ctx.addIssue({ code: 'custom', path: ['fromRange'], message: 'Enter the start of the range' });
  if (val.toRange === '')
    ctx.addIssue({ code: 'custom', path: ['toRange'], message: 'Enter the end of the range' });
  if (val.increment === '' || !(step >= 0.001)) {
    ctx.addIssue({ code: 'custom', path: ['increment'], message: 'Step must be at least 0.001' });
  }
  if (val.fromRange !== '' && val.toRange !== '' && to <= from) {
    ctx.addIssue({ code: 'custom', path: ['toRange'], message: 'End must be more than the start' });
  }
  if (step >= 0.001 && to > from && Math.floor((to - from) / step) + 1 > 1000) {
    ctx.addIssue({
      code: 'custom',
      path: ['increment'],
      message: 'This range gives more than 1000 values',
    });
  }
}

export const createAttributeSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Name is required')
      .max(60, 'Max 60 characters')
      .regex(/^[^<>"\\/]+$/, 'Cannot contain < > " \\ /'),
    isNumeric: z.boolean(),
    values: z.array(attributeValueSchema).max(500, 'At most 500 values'),
    fromRange: numberText('Start'),
    toRange: numberText('End'),
    increment: numberText('Step'),
  })
  .superRefine((val, ctx) => {
    if (val.isNumeric) checkRange(val, ctx);
    else checkValues(val.values, ctx);
  });

export const manageAttributeSchema = z
  .object({
    values: z.array(attributeValueSchema).max(500),
    renames: z.array(z.object({ value: z.string(), newValue: z.string().trim() })),
    fromRange: numberText('Start'),
    toRange: numberText('End'),
    increment: numberText('Step'),
    isNumeric: z.boolean(),
    existing: z.array(z.object({ value: z.string(), abbreviation: z.string() })),
  })
  .superRefine((val, ctx) => {
    if (val.isNumeric) {
      checkRange(val, ctx);
      return;
    }
    checkValues(val.values, ctx, val.existing);
    val.renames.forEach((r, i) => {
      if (r.newValue === r.value) return;
      if (r.newValue === '' || r.newValue.length > 60 || /[<>"\\]/.test(r.newValue)) {
        ctx.addIssue({
          code: 'custom',
          path: ['renames', i, 'newValue'],
          message: '1–60 characters without < > " \\',
        });
      } else if (
        val.renames.some((o, j) => j !== i && o.newValue.toLowerCase() === r.newValue.toLowerCase())
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['renames', i, 'newValue'],
          message: 'Duplicate value',
        });
      }
    });
  });

export type CreateAttributeFormValues = z.infer<typeof createAttributeSchema>;
export type ManageAttributeFormValues = z.infer<typeof manageAttributeSchema>;
