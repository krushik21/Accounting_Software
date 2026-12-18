'use client';

import type { FieldErrors, UseFormRegister, UseFormSetValue } from 'react-hook-form';
import { Checkbox } from '@/components/ui/checkbox';
import type { ItemFormValues } from '../schemas/items.schema';

/** "This item has variants" toggle and the choice of variant options (Colour, Size…). */
export function ItemVariantsSection({
  register,
  errors,
  setValue,
  hasVariants,
  attributeIds,
  attributes,
  locked,
}: {
  register: UseFormRegister<ItemFormValues>;
  errors: FieldErrors<ItemFormValues>;
  setValue: UseFormSetValue<ItemFormValues>;
  hasVariants: boolean;
  attributeIds: string[];
  attributes: { id: string; name: string }[];
  locked: boolean;
}) {
  return (
    <section className="space-y-3 rounded-lg border border-slate-200 p-3">
      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800">
        <Checkbox disabled={locked} {...register('hasVariants')} />
        <span>This item has variants (e.g. Colour, Size)</span>
      </label>
      {errors.hasVariants?.message ? (
        <p role="alert" className="text-xs font-medium text-red-600">
          {errors.hasVariants.message}
        </p>
      ) : null}
      {hasVariants ? (
        <div className="space-y-2">
          <p className="text-xs text-slate-500">
            Choose up to 5 options. They cannot change once the first variant exists.
          </p>
          <div className="flex flex-wrap gap-2">
            {attributes.map((a) => {
              const checked = attributeIds.includes(a.id);
              return (
                <label
                  key={a.id}
                  className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm ${
                    checked
                      ? 'border-blue-300 bg-blue-50 text-blue-800'
                      : 'border-slate-200 text-slate-700'
                  }`}
                >
                  <Checkbox
                    checked={checked}
                    disabled={locked || (!checked && attributeIds.length >= 5)}
                    onChange={() =>
                      setValue(
                        'attributeIds',
                        checked
                          ? attributeIds.filter((id) => id !== a.id)
                          : [...attributeIds, a.id],
                        { shouldDirty: true, shouldValidate: true },
                      )
                    }
                  />
                  {a.name}
                </label>
              );
            })}
            {attributes.length === 0 ? (
              <p className="text-xs text-amber-700">
                No attributes yet. Add them in the Attributes tab first.
              </p>
            ) : null}
          </div>
          {errors.attributeIds?.message ? (
            <p role="alert" className="text-xs font-medium text-red-600">
              {errors.attributeIds.message}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
