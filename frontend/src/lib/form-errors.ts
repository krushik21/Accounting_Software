import type { FieldErrors, FieldPath, FieldValues, UseFormSetError } from 'react-hook-form';
import { toast } from '@/lib/toast';
import { ApiClientError } from '@/services/api/api-error';

/**
 * Puts a server validation complaint under the matching input. `fieldMap` translates the backend's
 * field name ("supplierGroupId") to the form's ("groupId"). Returns the details that matched no
 * field so the caller can leave them in the banner.
 */
export function applyServerFieldErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fieldMap: Record<string, FieldPath<T>>,
): void {
  if (!(error instanceof ApiClientError)) return;
  for (const detail of error.details) {
    const field = detail.field ? fieldMap[detail.field] : undefined;
    if (field) setError(field, { type: 'server', message: detail.issue });
  }
}

function collectMessages(node: unknown, out: string[]) {
  if (!node || typeof node !== 'object') return;
  const n = node as { message?: unknown; [k: string]: unknown };
  if (typeof n.message === 'string' && n.message) out.push(n.message);
  for (const [k, v] of Object.entries(n)) {
    if (k === 'ref' || k === 'message' || k === 'type') continue;
    collectMessages(v, out);
  }
}

/**
 * Pass as the second argument of handleSubmit. When the form's own checks stop a save, say so in a
 * toast (a problem further down the drawer is easy to miss) and scroll to the first one.
 */
export function onInvalidSubmit<T extends FieldValues>(errors: FieldErrors<T>): void {
  const messages: string[] = [];
  collectMessages(errors, messages);
  toast.error('The form is not saved yet: please fix the highlighted fields', messages.slice(0, 4));
  setTimeout(() => {
    document
      .querySelector('[role="alert"], [aria-invalid="true"]')
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, 50);
}
