'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { FormActions } from '@/components/forms/FormActions';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { useAddHsnRate } from '../hooks/useItems';
import { addRateFormSchema, type HsnRateRowValues } from '../schemas/items.schema';
import type { HsnCode } from '../types/items.types';
import { EMPTY_ROW, RateFields, toRateInput } from './hsnRates';

/** Add a dated GST rate to an existing HSN / SAC code. */
export function HsnRateDrawer({ target, onClose }: { target: HsnCode; onClose: () => void }) {
  const addRateMutation = useAddHsnRate();
  const rateForm = useForm<HsnRateRowValues>({
    resolver: zodResolver(addRateFormSchema),
    defaultValues: EMPTY_ROW,
  });
  const rateValidFrom = rateForm.watch('validFrom');
  const addRateErr = addRateMutation.error;

  const onAddRate = (values: HsnRateRowValues) => {
    addRateMutation.mutate({ id: target.id, input: toRateInput(values) }, { onSuccess: onClose });
  };

  return (
    <Drawer
      open
      onClose={onClose}
      isDirty={rateForm.formState.isDirty}
      size="md"
      title={`Add GST rate – ${target.code}`}
      description="Every item using this code is re-sent to accounting with the new rate."
    >
      <DrawerForm
        onSubmit={rateForm.handleSubmit(onAddRate)}
        body={
          <>
            <ErrorBanner error={addRateErr} />
            <RateFields
              prefix=""
              validFrom={rateValidFrom}
              register={rateForm.register}
              errors={rateForm.formState.errors}
            />
          </>
        }
        footer={
          <FormActions
            onCancel={onClose}
            submitLabel="Add Rate"
            isSubmitting={addRateMutation.isPending}
          />
        }
      />
    </Drawer>
  );
}
