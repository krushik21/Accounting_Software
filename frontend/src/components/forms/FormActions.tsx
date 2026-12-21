import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface FormActionsProps {
  onCancel?: () => void;
  cancelLabel?: string;
  submitLabel?: string;
  isSubmitting?: boolean;
  disabled?: boolean;
  className?: string;
}

export function FormActions({
  onCancel,
  cancelLabel = 'Cancel',
  submitLabel = 'Save',
  isSubmitting = false,
  disabled = false,
  className,
}: FormActionsProps) {
  return (
    <div
      className={cn(
        'flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4',
        className,
      )}
    >
      {onCancel ? (
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          {cancelLabel}
        </Button>
      ) : null}
      <Button type="submit" disabled={isSubmitting || disabled}>
        {isSubmitting ? 'Saving...' : submitLabel}
      </Button>
    </div>
  );
}
