import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form';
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
