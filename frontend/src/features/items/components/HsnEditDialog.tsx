'use client';

import { useForm } from 'react-hook-form';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useUpdateHsnCode } from '../hooks/useItems';
import type { HsnCode } from '../types/items.types';

/** Edit the description of an HSN / SAC code (the code itself is fixed). */
export function HsnEditDialog({ target, onClose }: { target: HsnCode; onClose: () => void }) {
  const updateMutation = useUpdateHsnCode();
  const editForm = useForm<{ description: string }>({
    defaultValues: { description: target.description ?? '' },
  });

  const onEdit = (values: { description: string }) => {
    const description = values.description.trim();
    if (description.length < 2 || description.length > 300 || /[<>"\\]/.test(description)) {
      editForm.setError('description', {
        message: 'Description must be 2–300 characters without < > " \\',
      });
      return;
    }
    updateMutation.mutate({ id: target.id, input: { description } }, { onSuccess: onClose });
  };

  return (
    <Dialog
      open
      onClose={onClose}
      isDirty={editForm.formState.isDirty}
      title={`Edit ${target.code}`}
      description="The code itself cannot be changed."
    >
      <form onSubmit={editForm.handleSubmit(onEdit)} className="space-y-4" noValidate>
        <ErrorBanner error={updateMutation.error} />
        <FormField
          label="Description"
          htmlFor="hsn-edit-desc"
          error={editForm.formState.errors.description?.message}
        >
          <Input id="hsn-edit-desc" {...editForm.register('description')} />
        </FormField>
        <FormActions
          onCancel={onClose}
          submitLabel="Save"
          isSubmitting={updateMutation.isPending}
        />
      </form>
    </Dialog>
  );
}
