'use client';

import { useEffect } from 'react';
import { toast } from '@/lib/toast';
import { ApiClientError } from '@/services/api/api-error';

/**
 * Shows a failed save as a toast (the server's message, each detail, and a reference id) instead of
 * a box inside the form. Field validation stays red on the fields themselves (applyServerFieldErrors);
 * pass those field names as inlineFields so the toast carries only what is not on the form. Renders nothing; keep one in every form that saves to the API.
 */
export function ErrorBanner({
  error,
  inlineFields = [],
}: {
  error: unknown;
  /** Server field names already marked in red on the form; the toast does not repeat them. */
  inlineFields?: readonly string[];
}) {
  useEffect(() => {
    if (error instanceof ApiClientError) toast.fromError(error, inlineFields);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);
  return null;
}
