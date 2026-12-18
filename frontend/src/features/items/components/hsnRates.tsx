'use client';

import { parseMoney } from '@/lib/money';
import { useWatch, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import { FormField } from '@/components/forms/FormField';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { GST_RATE_CUTOFF, gstRatesFor } from '@/lib/validators/india';
import type { HsnFormValues, HsnRateRowValues } from '../schemas/items.schema';
import type { GstRatePercent, GstRateRow, RateRowInput } from '../types/items.types';

export const TREATMENTS = ['TAXABLE', 'NIL_RATED', 'EXEMPT', 'NON_GST'] as const;

export const EMPTY_ROW: HsnRateRowValues = {
  validFrom: GST_RATE_CUTOFF,
  minNetRate: '',
  maxNetRate: '',
  gstRate: Number.NaN,
  gstTreatment: '' as 'TAXABLE',
};

/** Textile apparel / footwear GST 2.0 slab: up to ₹2,500 per piece = 5%, above = 18%. */
export const APPAREL_PRESET: HsnRateRowValues[] = [
  {
    validFrom: GST_RATE_CUTOFF,
    minNetRate: '0',
    maxNetRate: '2500',
    gstRate: 5,
    gstTreatment: 'TAXABLE',
  },
  {
    validFrom: GST_RATE_CUTOFF,
    minNetRate: '2500.01',
    maxNetRate: '',
    gstRate: 18,
    gstTreatment: 'TAXABLE',
  },
];

export const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export function formatRateBand(r: GstRateRow): string {
  const min = r.minNetRate ?? 0;
  const max = r.maxNetRate ?? null;
  const band =
    min === 0 && max === null
      ? ''
      : max === null
        ? ` · above ${inr(min)}`
        : min === 0
          ? ` · up to ${inr(max)}`
          : ` · ${inr(min)}–${inr(max)}`;
  return `${r.gstRate}% ${r.gstTreatment === 'TAXABLE' ? '' : `(${r.gstTreatment})`}${band}`
    .replace('  ', ' ')
    .trim();
}

export function toRateInput(row: HsnRateRowValues): RateRowInput {
  return {
    validFrom: row.validFrom,
    minNetRate: parseMoney(row.minNetRate) ?? undefined,
    maxNetRate: parseMoney(row.maxNetRate),
    // The form only offers the allowed slabs (GST_RATE_OPTIONS) and zod checks them.
    gstRate: row.gstRate as GstRatePercent,
    gstTreatment: row.gstTreatment,
  };
}

interface RateFieldsProps {
  prefix: string;
  index?: number;
  validFrom: string;
  register: UseFormRegister<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  errors?: FieldErrors<HsnRateRowValues>;
}

/** One GST rate row: date, price band, rate and treatment. */
export function RateFields({ prefix, validFrom, register, errors }: RateFieldsProps) {
  const id = prefix.replace(/\./g, '-');
  const rates = gstRatesFor(validFrom || GST_RATE_CUTOFF);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <FormField
        label="Applies to bills from"
        htmlFor={`${id}-from`}
        required
        error={errors?.validFrom?.message}
      >
        <Input id={`${id}-from`} type="date" {...register(`${prefix}validFrom`)} />
      </FormField>
      <FormField
        label="GST Treatment"
        htmlFor={`${id}-treat`}
        required
        error={errors?.gstTreatment?.message}
      >
        <Select id={`${id}-treat`} {...register(`${prefix}gstTreatment`)}>
          <option value="">Select treatment</option>
          {TREATMENTS.map((t) => (
            <option key={t} value={t}>
              {t.replace('_', ' ')}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField
        label="GST Rate (%)"
        htmlFor={`${id}-rate`}
        required
        error={errors?.gstRate?.message}
      >
        <Select id={`${id}-rate`} {...register(`${prefix}gstRate`, { valueAsNumber: true })}>
          <option value="">Select rate</option>
          {rates.map((rate) => (
            <option key={rate} value={rate}>
              {rate}%
            </option>
          ))}
        </Select>
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField
          label="Net rate from (₹)"
          htmlFor={`${id}-min`}
          description="Per stock unit, before GST"
          error={errors?.minNetRate?.message}
        >
          <Input
            id={`${id}-min`}
            inputMode="decimal"
            placeholder="0"
            {...register(`${prefix}minNetRate`)}
          />
        </FormField>
        <FormField
          label="Up to (₹)"
          htmlFor={`${id}-max`}
          description="Blank = no limit"
          error={errors?.maxNetRate?.message}
        >
          <Input
            id={`${id}-max`}
            inputMode="decimal"
            placeholder="No limit"
            {...register(`${prefix}maxNetRate`)}
          />
        </FormField>
      </div>
    </div>
  );
}

export function RateRowWatcher({
  control,
  index,
  children,
}: {
  control: Control<HsnFormValues>;
  index: number;
  children: (validFrom: string) => React.ReactNode;
}) {
  const validFrom = useWatch({ control, name: `rates.${index}.validFrom` });
  return <>{children(validFrom)}</>;
}
