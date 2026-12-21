import { AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface FormActionsProps {
  onCancel?: () => void;
  cancelLabel?: string;
  submitLabel?: string;
  isSubmitting?: boolean;
  disabled?: boolean;
  className?: string;
  /**
   * What stops this form from saving, in plain words. Shown right above the buttons, so it is
   * seen wherever the form is scrolled to (the form's own checks never use a toast).
   */
  problems?: string[];
}

export function FormActions({
  onCancel,
  cancelLabel = 'Cancel',
  submitLabel = 'Save',
  isSubmitting = false,
  disabled = false,
  className,
  problems = [],
}: FormActionsProps) {
  const shown = problems.slice(0, 4);
  return (
    <div className={cn('space-y-3 border-t border-slate-200 pt-4', className)}>
      {shown.length ? (
        <div
          role="alert"
          className="flex gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-medium">
              {problems.length === 1
                ? 'One thing to fix before saving'
                : `${problems.length} things to fix before saving`}
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-red-700">
              {shown.map((p) => (
                <li key={p}>{p}</li>
              ))}
              {problems.length > shown.length ? (
                <li>and {problems.length - shown.length} more</li>
              ) : null}
            </ul>
          </div>
        </div>
      ) : null}
      <div className="flex items-center justify-end gap-2.5">
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
            {cancelLabel}
          </Button>
        ) : null}
        <Button type="submit" disabled={isSubmitting || disabled}>
          {isSubmitting ? 'Saving...' : submitLabel}
        </Button>
      </div>
    </div>
  );
}
