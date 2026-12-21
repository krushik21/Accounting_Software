'use client';

import { Plus, Trash2 } from 'lucide-react';
import {
  useFieldArray,
  type Control,
  type FieldErrors,
  type UseFormRegister,
} from 'react-hook-form';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import type { ItemFormValues } from '../schemas/items.schema';

/** Extra buying / selling units of a goods item (e.g. 1 Roll = 40 Meter). */
export function ItemUnitsSection({
  control,
  register,
  errors,
  uoms,
  stockUomId,
}: {
  control: Control<ItemFormValues>;
  register: UseFormRegister<ItemFormValues>;
  errors: FieldErrors<ItemFormValues>;
  uoms: { id: string; name: string }[];
  stockUomId: string;
}) {
  const { fields, append, remove } = useFieldArray({ control, name: 'units' });
  return (
    <section className="space-y-3 rounded-lg border border-slate-200 p-3">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold text-slate-800">Extra buying / selling units</p>
          <p className="text-xs text-slate-500">
            e.g. 1 Roll = 40 Meter. Mark &quot;variable&quot; when the quantity differs per roll.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={fields.length >= 10}
          onClick={() => append({ uomId: '', conversionFactor: '', isVariable: false })}
        >
          <Plus className="h-3.5 w-3.5" />
          Add unit
        </Button>
      </div>
      {fields.map((f, i) => (
        <div key={f.id} className="grid grid-cols-[1fr_8rem_auto_auto] items-start gap-2">
          <FormField label="" htmlFor={`unit-${i}`} error={errors.units?.[i]?.uomId?.message}>
            <Select id={`unit-${i}`} aria-label={`Unit ${i + 1}`} {...register(`units.${i}.uomId`)}>
              <option value="">Select unit</option>
              {uoms
                .filter((u) => u.id !== stockUomId)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </Select>
          </FormField>
          <FormField
            label=""
            htmlFor={`unit-f-${i}`}
            error={errors.units?.[i]?.conversionFactor?.message}
          >
            <Input
              id={`unit-f-${i}`}
              aria-label={`Stock units in one (unit ${i + 1})`}
              inputMode="decimal"
              placeholder="Factor"
              {...register(`units.${i}.conversionFactor`)}
            />
          </FormField>
          <label className="mt-2 flex items-center gap-1.5 text-xs text-slate-700">
            <Checkbox {...register(`units.${i}.isVariable`)} />
            Variable
          </label>
          <button
            type="button"
            aria-label={`Remove unit ${i + 1}`}
            onClick={() => remove(i)}
            className="mt-1.5 rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ))}
    </section>
  );
}
