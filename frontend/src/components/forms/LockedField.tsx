import { FormField } from './FormField';
import { Input } from '@/components/ui/input';

/**
 * A value that can no longer change (e.g. a customer's GSTIN once invoices exist). It is read-only
 * text, not a disabled input, because disabled inputs are dropped from the submitted form values.
 */
export function LockedField({
  label,
  value,
  reason = 'Locked: already used on documents',
}: {
  label: string;
  value: string;
  reason?: string;
}) {
  return (
    <FormField label={label} description={reason}>
      <Input readOnly value={value} />
    </FormField>
  );
}
