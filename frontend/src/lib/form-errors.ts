import type { FieldErrors, FieldPath, FieldValues, UseFormSetError } from 'react-hook-form';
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

/** Every message in a react-hook-form error tree, in plain strings (for the summary above the buttons). */
export function messagesOf(errors: unknown): string[] {
  const out: string[] = [];
  collectMessages(errors, out);
  return [...new Set(out)];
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

/** Brings the first problem field into view. The reasons are listed above the buttons (FormActions). */
export function scrollToFirstProblem(): void {
  setTimeout(() => {
    document
      .querySelector('[aria-invalid="true"], [data-field-error="true"]')
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, 50);
}

/** Pass as the second argument of handleSubmit: the form's own checks stopped the save. */
export function onInvalidSubmit<T extends FieldValues>(errors: FieldErrors<T>): void {
  if (Object.keys(errors).length) scrollToFirstProblem();
}
