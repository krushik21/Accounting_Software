'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/button';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { useDebounce } from '@/hooks/useDebounce';
import { allowDigitsOnly } from '@/lib/input-sanitizers';
import { hsnKindFromCode } from '@/lib/validators/india';
import { useCreateHsnCode, useSearchHsnCatalog } from '../hooks/useItems';
import { hsnFormSchema, type HsnFormValues } from '../schemas/items.schema';
import { APPAREL_PRESET, EMPTY_ROW, RateFields, RateRowWatcher, toRateInput } from './hsnRates';

/** Add an HSN / SAC code with its GST rate rows. Mount only while open (key per start code). */
export function HsnCreateDrawer({
  initial,
  onClose,
}: {
  initial?: { code: string; description: string };
  onClose: () => void;
}) {
  const [catalogSearchInDrawer, setCatalogSearchInDrawer] = useState('');
  const debouncedDrawerSearch = useDebounce(catalogSearchInDrawer, 250);
  const { data: drawerCatalog } = useSearchHsnCatalog(
    { search: debouncedDrawerSearch, kind: '', page: 1, pageSize: 8 },
    debouncedDrawerSearch.trim().length >= 2,
  );
  const createMutation = useCreateHsnCode();

  const {
    register,
    handleSubmit,
    setValue,
    control,
    watch,
    formState: { errors, isDirty },
  } = useForm<HsnFormValues>({
    resolver: zodResolver(hsnFormSchema),
    defaultValues: {
      code: initial?.code ?? '',
      description: initial?.description.slice(0, 300) ?? '',
      rates: [EMPTY_ROW],
    },
  });
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'rates' });
  const codeValue = watch('code');

  const onCreate = (values: HsnFormValues) => {
    createMutation.mutate(
      {
        code: values.code,
        description: values.description?.trim() || undefined,
        rates: values.rates.map(toRateInput),
      },
      { onSuccess: onClose },
    );
  };

  const createErr = createMutation.error;

  return (
    <Drawer
      open
      onClose={onClose}
      isDirty={isDirty}
      size="xl"
      title="Add HSN / SAC Code"
      description="Set the GST rate. Garments and footwear need a price band (up to ₹2,500 = 5%, above = 18%)."
    >
      <DrawerForm
        onSubmit={handleSubmit(onCreate)}
        body={
          <>
            <ErrorBanner error={createErr} />
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <p className="text-xs font-medium text-slate-700">
                Search imported GST catalog (6 or 8 digit usable codes)
              </p>
              <Input
                value={catalogSearchInDrawer}
                onChange={(e) => setCatalogSearchInDrawer(e.target.value)}
                placeholder="Search e.g. 51061010, 5208, cotton, 9965..."
                className="h-8 text-xs"
              />
              {(drawerCatalog?.codes ?? []).filter((e) => e.usableOnItems).length > 0 ? (
                <div className="max-h-32 space-y-1 overflow-y-auto pt-1">
                  {(drawerCatalog?.codes ?? [])
                    .filter((e) => e.usableOnItems)
                    .map((entry) => (
                      <button
                        key={entry.code}
                        type="button"
                        onClick={() => {
                          setValue('code', entry.code, {
                            shouldValidate: true,
                            shouldDirty: true,
                          });
                          setValue('description', entry.description.slice(0, 300), {
                            shouldDirty: true,
                          });
                        }}
                        className="flex w-full items-start gap-2 rounded px-2 py-1 text-left text-xs hover:bg-blue-50"
                      >
                        <span className="font-mono font-semibold text-blue-700">{entry.code}</span>
                        <span className="truncate text-slate-600">{entry.description}</span>
                      </button>
                    ))}
                </div>
              ) : null}
            </div>

            <FormField
              label="HSN / SAC Code"
              htmlFor="hsn-code"
              required
              description={
                codeValue.length >= 2
                  ? hsnKindFromCode(codeValue) === 'SERVICE'
                    ? 'SAC – Service (codes starting 99)'
                    : 'HSN – Goods'
                  : '6 or 8 digits. Services (SAC) start with 99'
              }
              error={errors.code?.message}
            >
              <Input
                id="hsn-code"
                placeholder="620520"
                maxLength={8}
                inputMode="numeric"
                className="font-mono"
                onInput={allowDigitsOnly}
                {...register('code')}
              />
            </FormField>

            <FormField label="Description" htmlFor="hsn-desc" error={errors.description?.message}>
              <Input
                id="hsn-desc"
                placeholder="Men's or boys' shirts of cotton"
                {...register('description')}
              />
            </FormField>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-800">GST rates</p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => replace(APPAREL_PRESET)}
                  >
                    Apparel preset (5% / 18%)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => append(EMPTY_ROW)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add row
                  </Button>
                </div>
              </div>
              {(errors.rates?.root?.message ?? errors.rates?.message) ? (
                <p role="alert" className="text-xs font-medium text-red-600">
                  {errors.rates?.root?.message ?? errors.rates?.message}
                </p>
              ) : null}
              {fields.map((field, index) => (
                <div key={field.id} className="space-y-3 rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500">Row {index + 1}</span>
                    {fields.length > 1 ? (
                      <button
                        type="button"
                        aria-label={`Remove row ${index + 1}`}
                        onClick={() => remove(index)}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                  <RateRowWatcher control={control} index={index}>
                    {(validFrom) => (
                      <RateFields
                        prefix={`rates.${index}.`}
                        validFrom={validFrom}
                        register={register}
                        errors={errors.rates?.[index]}
                      />
                    )}
                  </RateRowWatcher>
                </div>
              ))}
            </div>
          </>
        }
        footer={
          <FormActions
            onCancel={onClose}
            submitLabel="Create HSN / SAC"
            isSubmitting={createMutation.isPending}
          />
        }
      />
    </Drawer>
  );
}
